// Borrowed from obsidian-simple-chat's OpenRouterService (model list, pricing
// formatting, and sorting are copied wholesale; streaming/reasoning support removed).
import { requestUrl } from 'obsidian';
import { OPENROUTER_API_URL } from './constants';
import { ChatMessage } from './types';
import { log } from './utils/logger';

export interface OpenRouterModel {
	id: string;
	name: string;
	description: string;
	pricing: {
		prompt: string;
		completion: string;
		request?: string;
		image?: string;
	};
	context_length?: number;
	architecture?: {
		modality: string;
		tokenizer: string;
		instruct_type: string | null;
	};
	top_provider?: {
		max_completion_tokens: number | null;
		is_moderated: boolean;
	};
	per_request_limits?: {
		prompt_tokens: string;
		completion_tokens: string;
	} | null;
}

/**
 * Defines the available sorting options for models.
 */
export enum ModelSortOption {
	ALPHABETICAL = 'alphabetical',
	PROMPT_PRICE_ASC = 'prompt_price_asc',
	PROMPT_PRICE_DESC = 'prompt_price_desc',
	COMPLETION_PRICE_ASC = 'completion_price_asc',
	COMPLETION_PRICE_DESC = 'completion_price_desc'
}

/**
 * Represents the formatted information for a model, suitable for display.
 */
export interface FormattedModelInfo {
	id: string;
	displayName: string;
}

export class OpenRouterService {
	private availableModels: OpenRouterModel[] = [];
	private modelsLastFetched: number = 0;
	private cacheValidityDuration: number = 1000 * 60 * 60 * 24; // 24 hours in milliseconds

	/**
	 * Formats a price string (representing price per token) into price per million tokens.
	 * @param price The price string (e.g., "0.0000015") or undefined/null.
	 * @returns A formatted string representing the price per million tokens (e.g., "$1.50", "free", "<$0.01").
	 */
	private formatPricePerMillion(price: string | undefined | null): string {
		if (price === undefined || price === null) return '?'; // Indicate unknown price

		const numPrice = typeof price === 'string' ? parseFloat(price) : NaN;

		if (isNaN(numPrice)) return '?'; // Indicate invalid price string
		if (numPrice === 0) return 'free';

		const pricePerMillion = numPrice * 1000000;

		let formattedPrice: string;
		// Format based on magnitude
		if (pricePerMillion < 0.01) {
			formattedPrice = '<0.01';
		} else if (pricePerMillion < 10) {
			formattedPrice = pricePerMillion.toFixed(2);
		} else if (pricePerMillion < 100) {
			formattedPrice = pricePerMillion.toFixed(1);
		} else {
			formattedPrice = Math.round(pricePerMillion).toString();
		}

		// Remove trailing zeros after decimal point if they are redundant (e.g., "1.50" -> "1.5", "2.00" -> "2")
		if (formattedPrice.includes('.')) {
			formattedPrice = formattedPrice.replace(/(\.\d*?)0+$/, '$1');
			formattedPrice = formattedPrice.replace(/\.$/, '');
		}

		return `$${formattedPrice}`;
	}

	/**
	 * Checks if the model cache is valid.
	 * @returns true if models are cached and the cache hasn't expired.
	 */
	private isCacheValid(): boolean {
		return this.availableModels.length > 0 &&
			(Date.now() - this.modelsLastFetched) < this.cacheValidityDuration;
	}

	/**
	 * Fetches models from the OpenRouter API or returns cached models if available.
	 * @param apiKey The OpenRouter API key.
	 * @param forceRefresh Whether to force a refresh from the API instead of using cache.
	 * @returns A promise that resolves to an array of models.
	 * @throws Error if the API key is missing, the request fails, or the response is malformed.
	 */
	async fetchModels(apiKey: string, forceRefresh: boolean = false): Promise<OpenRouterModel[]> {
		if (!forceRefresh && this.isCacheValid()) {
			log.debug('OpenRouterService: Using cached models');
			return this.availableModels;
		}

		if (!apiKey) {
			throw new Error('OpenRouter API key is not set.');
		}

		let response;
		try {
			response = await requestUrl({
				url: `${OPENROUTER_API_URL}/models`,
				method: 'GET',
				headers: {
					'Authorization': `Bearer ${apiKey}`,
				},
				throw: false, // Prevent requestUrl from throwing on non-200 status
			});
		} catch (error) {
			log.error('Network or other error fetching models from OpenRouter:', error);
			throw new Error('Error connecting to OpenRouter. Check your network connection.');
		}

		if (response.status !== 200) {
			log.error(`Error fetching models from OpenRouter: ${response.status}`, response.text);
			let errorMessage = `Failed to fetch models from OpenRouter. Status: ${response.status}.`;
			if (response.status === 401) {
				errorMessage += ' Please check your API key.';
			}
			throw new Error(errorMessage);
		}

		const data = response.json;
		if (!data || !Array.isArray(data.data)) {
			log.error('Unexpected response structure from OpenRouter API:', data);
			throw new Error('Failed to parse model list from OpenRouter. Unexpected format.');
		}

		this.availableModels = data.data as OpenRouterModel[];
		this.modelsLastFetched = Date.now();
		log.debug(`Model cache updated at: ${this.modelsLastFetched}`);
		return this.availableModels;
	}

	/**
	 * Sorts an array of models based on specified criteria.
	 * @param models The array of models to sort.
	 * @param sortCriteria The sorting criteria enum value. Defaults to `ModelSortOption.ALPHABETICAL`.
	 * @returns The sorted array of models.
	 */
	sortModels(models: OpenRouterModel[], sortCriteria: ModelSortOption = ModelSortOption.ALPHABETICAL): OpenRouterModel[] {
		const modelsToSort = [...models];

		// Helper to get a consistent name for sorting
		const getModelName = (model: OpenRouterModel): string =>
			model.name?.toLowerCase() ?? model.id?.toLowerCase() ?? '';

		// Helper to parse price, handling 0, null/undefined, and invalid strings
		const parsePrice = (price: string | undefined | null): number => {
			if (price === undefined || price === null) return Infinity;
			const numPrice = parseFloat(price);
			return isNaN(numPrice) || numPrice < 0 ? Infinity : numPrice;
		};

		modelsToSort.sort((a, b) => {
			const nameA = getModelName(a);
			const nameB = getModelName(b);
			let comparison = 0;

			switch (sortCriteria) {
				case ModelSortOption.PROMPT_PRICE_ASC:
				case ModelSortOption.PROMPT_PRICE_DESC: {
					const priceA = parsePrice(a.pricing?.prompt);
					const priceB = parsePrice(b.pricing?.prompt);
					comparison = priceA - priceB;
					if (sortCriteria === ModelSortOption.PROMPT_PRICE_DESC) {
						comparison *= -1;
					}
					break;
				}
				case ModelSortOption.COMPLETION_PRICE_ASC:
				case ModelSortOption.COMPLETION_PRICE_DESC: {
					const priceA = parsePrice(a.pricing?.completion);
					const priceB = parsePrice(b.pricing?.completion);
					comparison = priceA - priceB;
					if (sortCriteria === ModelSortOption.COMPLETION_PRICE_DESC) {
						comparison *= -1;
					}
					break;
				}
				case ModelSortOption.ALPHABETICAL:
				default:
					comparison = nameA.localeCompare(nameB);
					break;
			}

			// Secondary sort: if primary comparison is equal, sort alphabetically
			if (comparison === 0 && sortCriteria !== ModelSortOption.ALPHABETICAL) {
				comparison = nameA.localeCompare(nameB);
			}

			return comparison;
		});

		return modelsToSort;
	}

	/**
	 * Formats a list of OpenRouter models for display purposes.
	 * @param models The array of models fetched from the API.
	 * @returns An array of FormattedModelInfo objects.
	 */
	getFormattedModels(models: OpenRouterModel[]): FormattedModelInfo[] {
		return models.map(model => {
			const modelName = model.name || model.id; // Fallback to ID if name is missing

			// Handle special cases like free models or auto-routing
			if (model.id === 'openrouter/auto') {
				return {
					id: model.id,
					displayName: `${modelName} | variable pricing`
				};
			}

			const promptPriceStr = this.formatPricePerMillion(model.pricing?.prompt);
			const completionPriceStr = this.formatPricePerMillion(model.pricing?.completion);

			if (model.id.includes(':free')) {
				return {
					id: model.id,
					displayName: `${modelName} | free | free`
				};
			} else {
				return {
					id: model.id,
					displayName: `${modelName} | ${promptPriceStr} in | ${completionPriceStr} out`
				};
			}
		});
	}

	/**
	 * Performs a non-streaming chat completion request to the OpenRouter API.
	 * @param apiKey The OpenRouter API key.
	 * @param model The model ID to use for completion.
	 * @param messages The chat messages to send.
	 * @returns A promise that resolves to the completion content string.
	 * @throws Error if the API key is missing, the request fails, or the response has no content.
	 */
	async getChatCompletion(apiKey: string, model: string, messages: ChatMessage[]): Promise<string> {
		if (!apiKey) {
			throw new Error('OpenRouter API key is not set. Please configure it in the plugin settings.');
		}

		const requestBody = {
			model: model,
			messages: messages,
			stream: false,
		};

		log.debug('OpenRouterService: Sending request:', JSON.stringify(requestBody, null, 2));

		let response;
		try {
			response = await requestUrl({
				url: `${OPENROUTER_API_URL}/chat/completions`,
				method: 'POST',
				headers: {
					'Authorization': `Bearer ${apiKey}`,
					'Content-Type': 'application/json',
				},
				body: JSON.stringify(requestBody),
				throw: false,
			});
		} catch (error) {
			log.error('OpenRouterService: Network or other error during completion:', error);
			throw new Error('Error connecting to OpenRouter. Check your network connection.');
		}

		if (response.status !== 200) {
			log.error(`OpenRouterService: Error fetching completion: ${response.status}`, response.text);
			let errorMessage = `LLM request failed. Status: ${response.status}.`;
			try {
				const errorJson = response.json;
				errorMessage += ` ${errorJson?.error?.message || response.text || ''}`;
			} catch {
				errorMessage += ` ${response.text || 'Could not read error body.'}`;
			}
			throw new Error(errorMessage);
		}

		const data = response.json;
		const content = data?.choices?.[0]?.message?.content;

		if (!content) {
			const finishReason = data?.choices?.[0]?.finish_reason ?? 'unknown';
			log.error(`OpenRouterService: No content in response. finish_reason: ${finishReason}`, data);
			throw new Error(`LLM returned no content (finish_reason: ${finishReason}).`);
		}

		log.debug('OpenRouterService: Received completion:', content);
		return content.trim();
	}
}
