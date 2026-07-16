import { DEFAULT_LOCAL_ENDPOINT, DEFAULT_PROMPT_TEMPLATE } from './constants';

export enum LogLevel {
	ERROR = 'ERROR',
	WARN = 'WARN',
	INFO = 'INFO',
	DEBUG = 'DEBUG',
}

export type ProviderType = 'local' | 'openrouter';

export interface PluginSettings {
	provider: ProviderType;

	// OpenRouter settings
	openRouterApiKey: string;
	openRouterModel: string;
	modelSortOrder: string;

	// Local endpoint settings (LM Studio, Ollama with OpenAI compat, etc.)
	localEndpointUrl: string;
	localApiKey: string;
	localModel: string;

	// Prompt template; must contain {selected_text}
	promptTemplate: string;

	// Logging settings
	enableLogging: boolean;
	logLevel: LogLevel;
}

export const DEFAULT_SETTINGS: PluginSettings = {
	provider: 'openrouter',
	openRouterApiKey: '',
	openRouterModel: '',
	modelSortOrder: 'alphabetical',
	localEndpointUrl: DEFAULT_LOCAL_ENDPOINT,
	localApiKey: '',
	localModel: '',
	promptTemplate: DEFAULT_PROMPT_TEMPLATE,
	enableLogging: false,
	logLevel: LogLevel.ERROR,
};

export interface ChatMessage {
	role: 'user' | 'assistant' | 'system';
	content: string;
}
