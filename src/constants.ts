export const OPENROUTER_API_URL = 'https://openrouter.ai/api/v1';
export const DEFAULT_LOCAL_ENDPOINT = 'http://localhost:1234/v1';

export const SELECTED_TEXT_PLACEHOLDER = '{selected_text}';

export const DEFAULT_PROMPT_TEMPLATE = `Please break this task down into smaller, actionable steps, to help make this more approachable. Please order the smaller atomic tasks logically. Only return valid markdown without quotes or backticks. For example:

- [ ] task 1
- [ ] task 2

Here is the task to breakdown:
${SELECTED_TEXT_PLACEHOLDER}`;

/** Callout type used when the model reply contains no markdown tasks. Styled in styles.css. */
export const REPLY_CALLOUT_TYPE = 'llm-reply';
