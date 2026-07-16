import { Editor, Notice, Plugin } from 'obsidian';
import { TodoBreakdownSettingsTab } from './SettingsTab';
import { OpenRouterService } from './OpenRouterService';
import { LocalLLMService } from './LocalLLMService';
import { BreakdownService } from './BreakdownService';
import { PluginSettings, DEFAULT_SETTINGS, ChatMessage } from './types';
import { log, initializeLogger } from './utils/logger';

export default class TodoBreakdownPlugin extends Plugin {
	settings: PluginSettings;
	openRouterService: OpenRouterService;
	localLLMService: LocalLLMService;
	breakdownService: BreakdownService;

	async onload() {
		log.debug('Loading Todo Breakdown plugin');
		await this.loadSettings();
		initializeLogger(this.settings);

		this.openRouterService = new OpenRouterService();
		this.localLLMService = new LocalLLMService();
		this.breakdownService = new BreakdownService(this);

		this.addSettingTab(new TodoBreakdownSettingsTab(this.app, this));

		// Right-click context menu entry, shown only when text is selected.
		this.registerEvent(
			this.app.workspace.on('editor-menu', (menu, editor) => {
				if (!editor.getSelection().trim()) {
					return;
				}
				menu.addItem(item => item
					.setTitle('Create task breakdown')
					.setIcon('list-checks')
					.onClick(() => this.breakdownService.breakdownSelection(editor)));
			})
		);

		// Command palette / hotkey entry; the service asserts that text is selected.
		this.addCommand({
			id: 'create-task-breakdown',
			name: 'Create task breakdown from selection',
			editorCallback: (editor: Editor) => {
				this.breakdownService.breakdownSelection(editor);
			}
		});

		// Prefetch OpenRouter models so the settings dropdown is warm.
		if (this.settings.provider === 'openrouter' && this.settings.openRouterApiKey) {
			this.openRouterService.fetchModels(this.settings.openRouterApiKey)
				.then(() => log.debug('Models prefetched on plugin load'))
				.catch(err => log.error('Error prefetching models:', err));
		}
	}

	onunload() {
		log.debug('Unloading Todo Breakdown plugin');
	}

	/**
	 * Sends a single-user-message completion request to the configured provider.
	 * @throws Error if the provider is not fully configured or the request fails.
	 */
	async getCompletion(prompt: string): Promise<string> {
		const messages: ChatMessage[] = [{ role: 'user', content: prompt }];

		if (this.settings.provider === 'local') {
			if (!this.settings.localModel) {
				throw new Error('No local model selected. Choose one in the plugin settings.');
			}
			return this.localLLMService.getChatCompletion(
				this.settings.localEndpointUrl,
				this.settings.localApiKey,
				this.settings.localModel,
				messages
			);
		}

		if (!this.settings.openRouterModel) {
			throw new Error('No OpenRouter model selected. Choose one in the plugin settings.');
		}
		return this.openRouterService.getChatCompletion(
			this.settings.openRouterApiKey,
			this.settings.openRouterModel,
			messages
		);
	}

	async loadSettings() {
		this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
	}

	async saveSettings() {
		await this.saveData(this.settings);
		initializeLogger(this.settings);
	}
}
