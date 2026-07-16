import { App, PluginSettingTab, Setting, Notice, DropdownComponent, TextAreaComponent } from 'obsidian';
import TodoBreakdownPlugin from './main';
import { OpenRouterService, OpenRouterModel, ModelSortOption } from './OpenRouterService';
import { LocalLLMService } from './LocalLLMService';
import { ProviderType } from './types';
import { DEFAULT_PROMPT_TEMPLATE, DEFAULT_LOCAL_ENDPOINT, SELECTED_TEXT_PLACEHOLDER } from './constants';
import { log, initializeLogger } from './utils/logger';
import { LogLevel } from './types';

export class TodoBreakdownSettingsTab extends PluginSettingTab {
	plugin: TodoBreakdownPlugin;
	openRouterService: OpenRouterService;
	localLLMService: LocalLLMService;

	private openRouterModels: OpenRouterModel[] = [];
	private localModels: string[] = [];
	private openRouterModelDropdown: DropdownComponent | null = null;
	private localModelDropdown: DropdownComponent | null = null;
	private templateTextArea: TextAreaComponent | null = null;
	private templateWarningEl: HTMLElement | null = null;

	constructor(app: App, plugin: TodoBreakdownPlugin) {
		super(app, plugin);
		this.plugin = plugin;
		this.openRouterService = plugin.openRouterService;
		this.localLLMService = plugin.localLLMService;
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();
		this.openRouterModelDropdown = null;
		this.localModelDropdown = null;

		// ========== PROVIDER ==========
		new Setting(containerEl).setName('Provider').setHeading();
		containerEl.createEl('p', { text: 'Choose which LLM provider breaks down your tasks.', cls: 'tb-setting-section-description' });

		new Setting(containerEl)
			.setName('API provider')
			.setDesc('Local endpoint works with any OpenAI-compatible server, such as LM Studio.')
			.addDropdown(dropdown => {
				dropdown
					.addOption('openrouter', 'OpenRouter')
					.addOption('local', 'Local LLM endpoint')
					.setValue(this.plugin.settings.provider)
					.onChange(async (value) => {
						this.plugin.settings.provider = value as ProviderType;
						await this.plugin.saveSettings();
						this.display(); // Re-render to show the matching provider section
					});
			});

		if (this.plugin.settings.provider === 'openrouter') {
			this.renderOpenRouterSettings(containerEl);
		} else {
			this.renderLocalSettings(containerEl);
		}

		this.renderPromptSettings(containerEl);
		this.renderLoggingSettings(containerEl);

		// Populate the model dropdown for the active provider (quietly; no notices).
		if (this.plugin.settings.provider === 'openrouter') {
			this.fetchOpenRouterModels(false);
		} else {
			this.fetchLocalModels(false);
		}
	}

	// ========== OPENROUTER ==========
	private renderOpenRouterSettings(containerEl: HTMLElement): void {
		new Setting(containerEl).setName('OpenRouter').setHeading();
		containerEl.createEl('p', { text: 'Configure your OpenRouter connection and pick a model.', cls: 'tb-setting-section-description' });

		new Setting(containerEl)
			.setName('OpenRouter API key')
			.setDesc('Enter your OpenRouter API key; you can get one from openrouter.ai')
			.addText(text => {
				text
					.setPlaceholder('sk-or-v1-...')
					.setValue(this.plugin.settings.openRouterApiKey)
					.onChange(async (value) => {
						const trimmedValue = value.trim();
						if (this.plugin.settings.openRouterApiKey !== trimmedValue) {
							this.plugin.settings.openRouterApiKey = trimmedValue;
							await this.plugin.saveSettings();
							new Notice('API key saved. Refreshing models...');
							this.openRouterModels = [];
							this.populateOpenRouterModelDropdown();
							// Force a refresh so the new key is actually used (the service
							// cache may still hold models fetched with the old key).
							await this.fetchOpenRouterModels(false, true);
						}
					});
				text.inputEl.setAttribute('type', 'password');
			});

		new Setting(containerEl)
			.setName('Model sorting')
			.setDesc('Choose how to sort the OpenRouter model list in the dropdown below.')
			.addDropdown(dropdown => {
				dropdown
					.addOption(ModelSortOption.ALPHABETICAL, 'Alphabetical')
					.addOption(ModelSortOption.PROMPT_PRICE_ASC, 'Prompt price: ascending')
					.addOption(ModelSortOption.PROMPT_PRICE_DESC, 'Prompt price: descending')
					.addOption(ModelSortOption.COMPLETION_PRICE_ASC, 'Completion price: ascending')
					.addOption(ModelSortOption.COMPLETION_PRICE_DESC, 'Completion price: descending')
					.setValue(this.plugin.settings.modelSortOrder)
					.onChange(async (value) => {
						this.plugin.settings.modelSortOrder = value;
						await this.plugin.saveSettings();
						this.populateOpenRouterModelDropdown();
					});
			});

		new Setting(containerEl)
			.setName('Model')
			.setDesc('Select the model used to break down tasks. Prices are per million tokens.')
			.addDropdown(dropdown => {
				this.openRouterModelDropdown = dropdown;
				dropdown.addOption('', '-- Select a model --');
				dropdown.setValue(this.plugin.settings.openRouterModel);
				dropdown.onChange(async (value) => {
					this.plugin.settings.openRouterModel = value;
					await this.plugin.saveSettings();
				});
			});

		new Setting(containerEl)
			.setName('Refresh model list')
			.setDesc('Fetch the latest available models from OpenRouter. The list also refreshes when this settings tab is opened (at most once every 24 hours).')
			.addButton(button => button
				.setButtonText('Refresh models')
				.setCta()
				.onClick(async () => {
					await this.fetchOpenRouterModels(true, true);
				}));
	}

	private populateOpenRouterModelDropdown(): void {
		const dropdown = this.openRouterModelDropdown;
		if (!dropdown) return;

		const currentSelectedValue = dropdown.getValue();
		dropdown.selectEl.empty();

		if (!this.plugin.settings.openRouterApiKey) {
			dropdown.addOption('', 'Enter API key to load models');
			dropdown.setDisabled(true);
			dropdown.setValue('');
			return;
		}

		dropdown.setDisabled(false);

		if (this.openRouterModels.length === 0) {
			dropdown.addOption('', 'No models found or API key invalid');
			dropdown.setValue('');
			return;
		}

		const sortedModels = this.openRouterService.sortModels(
			this.openRouterModels,
			this.plugin.settings.modelSortOrder as ModelSortOption
		);
		const formattedModels = this.openRouterService.getFormattedModels(sortedModels);

		dropdown.addOption('', '-- Select a model --');
		formattedModels.forEach(model => {
			dropdown.addOption(model.id, model.displayName);
		});

		const savedModel = this.plugin.settings.openRouterModel;
		const valueToSelect = formattedModels.some(m => m.id === currentSelectedValue) ? currentSelectedValue : savedModel;
		if (valueToSelect && formattedModels.some(m => m.id === valueToSelect)) {
			dropdown.setValue(valueToSelect);
		} else {
			dropdown.setValue('');
		}
	}

	/**
	 * Fetches OpenRouter models and repopulates the dropdown.
	 * @param showNotices If true, displays loading and result notices.
	 * @param forceRefresh If true, bypasses the service's model cache.
	 */
	private async fetchOpenRouterModels(showNotices: boolean = true, forceRefresh: boolean = false): Promise<void> {
		if (!this.plugin.settings.openRouterApiKey) {
			if (showNotices) {
				new Notice('Please enter your OpenRouter API key first.');
			}
			this.openRouterModels = [];
			this.populateOpenRouterModelDropdown();
			return;
		}

		let loadingNotice;
		if (showNotices) {
			loadingNotice = new Notice('Fetching models from OpenRouter...', 0);
		}

		try {
			this.openRouterModels = await this.openRouterService.fetchModels(
				this.plugin.settings.openRouterApiKey,
				forceRefresh
			);
		} catch (error) {
			log.error('SettingsTab: Failed to fetch models:', error);
			this.openRouterModels = [];
			const message = error instanceof Error ? error.message : String(error);
			new Notice(message);
		}
		this.populateOpenRouterModelDropdown();

		loadingNotice?.hide();
		if (showNotices && this.openRouterModels.length > 0) {
			new Notice('Model list updated successfully.');
		}
	}

	// ========== LOCAL ENDPOINT ==========
	private renderLocalSettings(containerEl: HTMLElement): void {
		new Setting(containerEl).setName('Local LLM endpoint').setHeading();
		containerEl.createEl('p', { text: 'Point at any OpenAI-compatible server, such as LM Studio or Ollama.', cls: 'tb-setting-section-description' });

		new Setting(containerEl)
			.setName('Endpoint URL')
			.setDesc(`Base URL of the local server, including the API version path. Default: ${DEFAULT_LOCAL_ENDPOINT}`)
			.addText(text => text
				.setPlaceholder(DEFAULT_LOCAL_ENDPOINT)
				.setValue(this.plugin.settings.localEndpointUrl)
				.onChange(async (value) => {
					this.plugin.settings.localEndpointUrl = value.trim();
					await this.plugin.saveSettings();
				}));

		new Setting(containerEl)
			.setName('API key (optional)')
			.setDesc('Most local servers do not require one; leave blank if unsure.')
			.addText(text => {
				text
					.setPlaceholder('optional')
					.setValue(this.plugin.settings.localApiKey)
					.onChange(async (value) => {
						this.plugin.settings.localApiKey = value.trim();
						await this.plugin.saveSettings();
					});
				text.inputEl.setAttribute('type', 'password');
			});

		new Setting(containerEl)
			.setName('Model')
			.setDesc('Select the model used to break down tasks.')
			.addDropdown(dropdown => {
				this.localModelDropdown = dropdown;
				dropdown.addOption('', '-- Select a model --');
				dropdown.setValue(this.plugin.settings.localModel);
				dropdown.onChange(async (value) => {
					this.plugin.settings.localModel = value;
					await this.plugin.saveSettings();
				});
			});

		new Setting(containerEl)
			.setName('Refresh model list')
			.setDesc('Fetch the list of models currently loaded on the local server.')
			.addButton(button => button
				.setButtonText('Refresh models')
				.setCta()
				.onClick(async () => {
					await this.fetchLocalModels(true);
				}));
	}

	private populateLocalModelDropdown(): void {
		const dropdown = this.localModelDropdown;
		if (!dropdown) return;

		const currentSelectedValue = dropdown.getValue();
		dropdown.selectEl.empty();

		if (!this.plugin.settings.localEndpointUrl) {
			dropdown.addOption('', 'Set the endpoint URL to load models');
			dropdown.setDisabled(true);
			dropdown.setValue('');
			return;
		}

		dropdown.setDisabled(false);

		if (this.localModels.length === 0) {
			dropdown.addOption('', 'No models found; is the server running?');
			dropdown.setValue('');
			return;
		}

		dropdown.addOption('', '-- Select a model --');
		this.localModels.forEach(id => {
			dropdown.addOption(id, id);
		});

		const savedModel = this.plugin.settings.localModel;
		const valueToSelect = this.localModels.includes(currentSelectedValue) ? currentSelectedValue : savedModel;
		if (valueToSelect && this.localModels.includes(valueToSelect)) {
			dropdown.setValue(valueToSelect);
		} else {
			dropdown.setValue('');
		}
	}

	/**
	 * Fetches models from the local endpoint and repopulates the dropdown.
	 * @param showNotices If true, displays loading and result notices.
	 */
	private async fetchLocalModels(showNotices: boolean = true): Promise<void> {
		if (!this.plugin.settings.localEndpointUrl) {
			if (showNotices) {
				new Notice('Please set the local endpoint URL first.');
			}
			this.localModels = [];
			this.populateLocalModelDropdown();
			return;
		}

		let loadingNotice;
		if (showNotices) {
			loadingNotice = new Notice('Fetching models from local endpoint...', 0);
		}

		try {
			this.localModels = await this.localLLMService.fetchModels(
				this.plugin.settings.localEndpointUrl,
				this.plugin.settings.localApiKey
			);
		} catch (error) {
			log.error('SettingsTab: Failed to fetch local models:', error);
			this.localModels = [];
			if (showNotices) {
				const message = error instanceof Error ? error.message : String(error);
				new Notice(message);
			}
		}
		this.populateLocalModelDropdown();

		loadingNotice?.hide();
		if (showNotices && this.localModels.length > 0) {
			new Notice('Model list updated successfully.');
		}
	}

	// ========== PROMPT TEMPLATE ==========
	private renderPromptSettings(containerEl: HTMLElement): void {
		new Setting(containerEl).setName('Prompt').setHeading();
		containerEl.createEl('p', {
			text: `This template is sent to the model; ${SELECTED_TEXT_PLACEHOLDER} is replaced with your highlighted text.`,
			cls: 'tb-setting-section-description'
		});

		const templateSetting = new Setting(containerEl)
			.setName('Prompt template')
			.addTextArea(textArea => {
				this.templateTextArea = textArea;
				textArea
					.setValue(this.plugin.settings.promptTemplate)
					.onChange(async (value) => {
						this.plugin.settings.promptTemplate = value;
						await this.plugin.saveSettings();
						this.updateTemplateWarning();
					});
				textArea.inputEl.rows = 12;
				textArea.inputEl.addClass('tb-prompt-textarea');
			});
		templateSetting.settingEl.addClass('tb-prompt-setting');

		this.templateWarningEl = containerEl.createEl('p', { cls: 'tb-template-warning' });
		this.updateTemplateWarning();

		new Setting(containerEl)
			.setName('Reset prompt template')
			.setDesc('Restore the default prompt template.')
			.addButton(button => button
				.setButtonText('Reset to default')
				.onClick(async () => {
					this.plugin.settings.promptTemplate = DEFAULT_PROMPT_TEMPLATE;
					await this.plugin.saveSettings();
					this.templateTextArea?.setValue(DEFAULT_PROMPT_TEMPLATE);
					this.updateTemplateWarning();
					new Notice('Prompt template reset to default.');
				}));
	}

	private updateTemplateWarning(): void {
		if (!this.templateWarningEl) return;

		if (this.plugin.settings.promptTemplate.includes(SELECTED_TEXT_PLACEHOLDER)) {
			this.templateWarningEl.setText('');
			this.templateWarningEl.addClass('tb-hidden');
		} else {
			this.templateWarningEl.setText(
				`Warning: the template does not contain ${SELECTED_TEXT_PLACEHOLDER}. Your selection will be appended to the end of the prompt instead.`
			);
			this.templateWarningEl.removeClass('tb-hidden');
		}
	}

	// ========== LOGGING ==========
	private renderLoggingSettings(containerEl: HTMLElement): void {
		new Setting(containerEl).setName('Logging').setHeading();
		containerEl.createEl('p', {
			text: 'Enable logging to help troubleshoot issues. Logs will appear in the developer console (View -> Toggle Developer Tools -> Console).',
			cls: 'tb-setting-section-description'
		});

		let loggingLevelSetting: Setting;

		new Setting(containerEl)
			.setName('Enable logging')
			.setDesc('Turn on logging to the developer console.')
			.addToggle(toggle => toggle
				.setValue(this.plugin.settings.enableLogging)
				.onChange(async (value) => {
					this.plugin.settings.enableLogging = value;
					await this.plugin.saveSettings();
					initializeLogger(this.plugin.settings);
					if (loggingLevelSetting) {
						loggingLevelSetting.settingEl.toggleClass('tb-hidden', !value);
					}
				}));

		loggingLevelSetting = new Setting(containerEl)
			.setName('Logging level')
			.setDesc('Select the level of detail for logs.')
			.addDropdown(dropdown => {
				dropdown
					.addOption(LogLevel.ERROR, 'Errors only')
					.addOption(LogLevel.WARN, 'Warnings & errors')
					.addOption(LogLevel.INFO, 'Info, warnings & errors')
					.addOption(LogLevel.DEBUG, 'Debug (all logs)')
					.setValue(this.plugin.settings.logLevel)
					.onChange(async (value) => {
						this.plugin.settings.logLevel = value as LogLevel;
						await this.plugin.saveSettings();
						initializeLogger(this.plugin.settings);
					});
			});

		loggingLevelSetting.settingEl.toggleClass('tb-hidden', !this.plugin.settings.enableLogging);
	}
}
