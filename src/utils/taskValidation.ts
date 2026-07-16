/**
 * Deterministic validation and cleanup of LLM replies.
 *
 * A "task line" is a markdown checkbox item, e.g. `- [ ] do the thing`.
 * Bulleted (`-`, `*`, `+`) and numbered (`1.`, `1)`) checkboxes are accepted,
 * with any leading indentation (nested subtasks are preserved).
 */

const TASK_LINE_REGEX = /^\s*(?:[-*+]|\d+[.)])\s+\[[ xX]\]\s+\S.*$/;

export type ValidationOutcome =
	/** The reply contained only task lines (and blank lines); safe to insert as-is. */
	| { kind: 'tasks'; tasks: string[] }
	/** The reply mixed task lines with other text; `tasks` holds the cleaned-up task lines. */
	| { kind: 'cleaned'; tasks: string[] }
	/** No task lines found; the raw reply should be shown to the user instead. */
	| { kind: 'no-tasks'; reply: string };

/** Returns true if the line is a markdown checkbox task. */
export function isTaskLine(line: string): boolean {
	return TASK_LINE_REGEX.test(line);
}

/**
 * Validates an LLM reply and, when necessary, strips it down to just its task lines.
 * @param reply The raw text returned by the model.
 */
export function validateBreakdownReply(reply: string): ValidationOutcome {
	const lines = reply.split('\n');
	const taskLines = lines.filter(isTaskLine);

	if (taskLines.length === 0) {
		return { kind: 'no-tasks', reply: reply.trim() };
	}

	const hasExtraText = lines.some(line => line.trim() !== '' && !isTaskLine(line));
	if (hasExtraText) {
		return { kind: 'cleaned', tasks: taskLines };
	}

	return { kind: 'tasks', tasks: taskLines };
}
