import { describe, it, expect } from 'vitest';
import { validateBreakdownReply } from './taskValidation';

describe('validateBreakdownReply', () => {
	it('passes a reply containing only tasks, preserving order and nesting', () => {
		const reply = '- [ ] first task\n\n  - [ ] nested subtask\n- [x] already done\n2) [ ] numbered task';

		const outcome = validateBreakdownReply(reply);

		expect(outcome).toEqual({
			kind: 'tasks',
			tasks: ['- [ ] first task', '  - [ ] nested subtask', '- [x] already done', '2) [ ] numbered task'],
		});
	});

	it('strips surrounding prose and keeps only the task lines', () => {
		const reply = 'Sure! Here is a breakdown:\n\n- [ ] buy paint\n- [ ] tape the trim\n\nLet me know if you need more detail.';

		const outcome = validateBreakdownReply(reply);

		expect(outcome).toEqual({
			kind: 'cleaned',
			tasks: ['- [ ] buy paint', '- [ ] tape the trim'],
		});
	});

	it('reports no-tasks with the trimmed reply when the model returns plain prose', () => {
		const reply = '\nI need more context to break this down. Could you clarify the goal?\n';

		const outcome = validateBreakdownReply(reply);

		expect(outcome).toEqual({
			kind: 'no-tasks',
			reply: 'I need more context to break this down. Could you clarify the goal?',
		});
	});

	it('does not treat plain bullets or empty checkboxes as tasks', () => {
		const reply = '- just a bullet point\n* another bullet\n- [ ] \n- [] malformed checkbox';

		const outcome = validateBreakdownReply(reply);

		expect(outcome.kind).toBe('no-tasks');
	});
});
