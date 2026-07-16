import { Editor, Notice } from 'obsidian';
import TodoBreakdownPlugin from './main';
import { REPLY_CALLOUT_TYPE, SELECTED_TEXT_PLACEHOLDER } from './constants';
import { validateBreakdownReply } from './utils/taskValidation';
import { log } from './utils/logger';

export class BreakdownService {
	constructor(private plugin: TodoBreakdownPlugin) {}

	/**
	 * Breaks the current editor selection down into subtasks and inserts them
	 * below the selection. The original text is left untouched.
	 */
	async breakdownSelection(editor: Editor): Promise<void> {
		// Data assertion: something must be selected before we call out to the LLM.
		const selection = editor.getSelection();
		if (!selection || !selection.trim()) {
			new Notice('Select the text you want to break down first.');
			return;
		}

		const prompt = this.buildPrompt(selection);

		// Capture the insertion anchor now; the selection may be gone by the time the reply arrives.
		const endLine = Math.max(editor.getCursor('from').line, editor.getCursor('to').line);

		const loadingNotice = new Notice('Breaking down task…', 0);
		let reply: string;
		try {
			reply = await this.plugin.getCompletion(prompt);
		} catch (error) {
			log.error('BreakdownService: LLM request failed:', error);
			const message = error instanceof Error ? error.message : String(error);
			new Notice(`Task breakdown failed: ${message}`);
			return;
		} finally {
			loadingNotice.hide();
		}

		const outcome = validateBreakdownReply(reply);

		let block: string;
		switch (outcome.kind) {
			case 'tasks':
				block = outcome.tasks.join('\n');
				break;
			case 'cleaned':
				block = outcome.tasks.join('\n');
				new Notice('The model reply included extra text; kept only the tasks.');
				break;
			case 'no-tasks':
				block = this.buildReplyCallout(outcome.reply);
				new Notice('The model reply contained no tasks; inserted it as a reply block instead.');
				break;
		}

		this.insertBelowLine(editor, endLine, block);
	}

	/**
	 * Fills the prompt template with the selected text. If the template is missing
	 * the placeholder, the selection is appended to the end so it still reaches the model.
	 */
	private buildPrompt(selection: string): string {
		const template = this.plugin.settings.promptTemplate;
		if (template.includes(SELECTED_TEXT_PLACEHOLDER)) {
			// split/join instead of replace() so `$` sequences in the selection aren't interpreted
			return template.split(SELECTED_TEXT_PLACEHOLDER).join(selection);
		}
		log.warn('BreakdownService: Prompt template is missing the placeholder; appending selection.');
		return `${template}\n\n${selection}`;
	}

	/** Wraps a non-task reply in a callout so it reads as an annotation, not note content. */
	private buildReplyCallout(reply: string): string {
		const body = reply.split('\n').map(line => `> ${line}`);
		return [`> [!${REPLY_CALLOUT_TYPE}] Model reply (no tasks found)`, ...body].join('\n');
	}

	/** Inserts a block on its own paragraph after the given line, preserving existing text. */
	private insertBelowLine(editor: Editor, line: number, block: string): void {
		const anchorLine = Math.min(line, editor.lineCount() - 1);
		const endOfLine = { line: anchorLine, ch: editor.getLine(anchorLine).length };
		editor.replaceRange(`\n\n${block}`, endOfLine);
	}
}
