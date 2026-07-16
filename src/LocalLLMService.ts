import { requestUrl } from 'obsidian';
import { ChatMessage } from './types';
import { log } from './utils/logger';

/**
 * Client for a local OpenAI-compatible endpoint such as LM Studio
 * (GET /models and POST /chat/completions under a base URL like http://localhost:1234/v1).
 */
export class LocalLLMService {

	/** Strips trailing slashes so paths can be appended consistently. */
	private normalizeBaseUrl(endpointUrl: string): string {
		return endpointUrl.trim().replace(/\/+$/, '');
	}

	private buildHeaders(apiKey: string): Record<string, string> {
		const headers: Record<string, string> = { 'Content-Type': 'application/json' };
		if (apiKey) {
			headers['Authorization'] = `Bearer ${apiKey}`;
		}
		return headers;
	}

	/**
	 * Fetches the list of model IDs from the local endpoint.
	 * @param endpointUrl Base URL of the endpoint (e.g. http://localhost:1234/v1).
	 * @param apiKey Optional API key; most local servers don't require one.
	 * @returns A promise resolving to the available model IDs.
	 * @throws Error if the endpoint is unreachable or the response is malformed.
	 */
	async fetchModels(endpointUrl: string, apiKey: string = ''): Promise<string[]> {
		const baseUrl = this.normalizeBaseUrl(endpointUrl);
		if (!baseUrl) {
			throw new Error('Local endpoint URL is not set.');
		}

		let response;
		try {
			response = await requestUrl({
				url: `${baseUrl}/models`,
				method: 'GET',
				headers: this.buildHeaders(apiKey),
				throw: false,
			});
		} catch (error) {
			log.error('LocalLLMService: Error fetching models:', error);
			throw new Error(`Could not reach local endpoint at ${baseUrl}. Is the server running?`);
		}

		if (response.status !== 200) {
			log.error(`LocalLLMService: Error fetching models: ${response.status}`, response.text);
			throw new Error(`Failed to fetch models from local endpoint. Status: ${response.status}.`);
		}

		const data = response.json;
		if (!data || !Array.isArray(data.data)) {
			log.error('LocalLLMService: Unexpected response structure:', data);
			throw new Error('Failed to parse model list from local endpoint. Unexpected format.');
		}

		return data.data
			.map((model: any) => model?.id)
			.filter((id: any): id is string => typeof id === 'string' && id.length > 0);
	}

	/**
	 * Performs a non-streaming chat completion request against the local endpoint.
	 * @param endpointUrl Base URL of the endpoint.
	 * @param apiKey Optional API key.
	 * @param model The model ID to use.
	 * @param messages The chat messages to send.
	 * @returns A promise that resolves to the completion content string.
	 * @throws Error if the request fails or the response has no content.
	 */
	async getChatCompletion(endpointUrl: string, apiKey: string, model: string, messages: ChatMessage[]): Promise<string> {
		const baseUrl = this.normalizeBaseUrl(endpointUrl);
		if (!baseUrl) {
			throw new Error('Local endpoint URL is not set. Please configure it in the plugin settings.');
		}

		const requestBody = {
			model: model,
			messages: messages,
			stream: false,
		};

		log.debug('LocalLLMService: Sending request:', JSON.stringify(requestBody, null, 2));

		let response;
		try {
			response = await requestUrl({
				url: `${baseUrl}/chat/completions`,
				method: 'POST',
				headers: this.buildHeaders(apiKey),
				body: JSON.stringify(requestBody),
				throw: false,
			});
		} catch (error) {
			log.error('LocalLLMService: Error during completion:', error);
			throw new Error(`Could not reach local endpoint at ${baseUrl}. Is the server running?`);
		}

		if (response.status !== 200) {
			log.error(`LocalLLMService: Error fetching completion: ${response.status}`, response.text);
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
			log.error('LocalLLMService: No content in response.', data);
			throw new Error('LLM returned no content.');
		}

		log.debug('LocalLLMService: Received completion:', content);
		return content.trim();
	}
}
