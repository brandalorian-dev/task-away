import { describe, expect, it } from 'vitest';
import { toDue } from '#lib/server/due-date.ts';
import { buildListView, pickLocale } from './list-view';
import type { TaskList, TaskListItem } from './service';

const TZ = 'America/Chicago';
const now = new Date('2026-11-30T18:00:00Z'); // Mon Nov 30, noon in Chicago

function item(
	name: string,
	dueDate = '',
	dueTime = '',
	extra: Partial<TaskListItem> = {}
): TaskListItem {
	const due = toDue({ dueDate, dueTime }, TZ);
	return {
		id: name,
		name,
		dueAt: due.dueAt,
		dueHasTime: due.dueHasTime,
		closedAt: null,
		version: 1,
		status: { id: 's', name: 'To Do', kind: 'open' },
		category: null,
		assignee: { id: 'u', displayName: 'sam' },
		permissions: { editStatus: true },
		...extra
	};
}

const opts = { timeZone: TZ, locale: 'en-US', now, showAssignee: true };

describe('buildListView', () => {
	it('groups open tasks into due sections in a fixed order, skipping empty ones', () => {
		const list: TaskList = {
			open: [
				item('Yesterday', '2026-11-29'),
				item('This morning', '2026-11-30', '09:00'),
				item('Tonight', '2026-11-30', '19:00'),
				item('Tomorrow', '2026-12-01'),
				item('Next month', '2026-12-30'),
				item('Someday')
			],
			completed: [],
			hasMoreCompleted: false
		};
		const view = buildListView(list, opts);
		expect(view.sections.map((s) => [s.title, s.rows.map((r) => r.name)])).toEqual([
			['Overdue', ['Yesterday', 'This morning']],
			['Today', ['Tonight']],
			['Tomorrow', ['Tomorrow']],
			['Later', ['Next month']],
			['No due date', ['Someday']]
		]);
		expect(view.sections[0].rows.every((r) => r.overdue)).toBe(true);
		expect(view.sections[1].rows[0]).toMatchObject({ dueLabel: 'Today, 7:00 PM', overdue: false });
	});

	it('marks completed rows done and never overdue', () => {
		const view = buildListView(
			{
				open: [],
				completed: [item('Done', '2026-11-29', '', { closedAt: new Date('2026-11-30T15:00:00Z') })],
				hasMoreCompleted: false
			},
			opts
		);
		expect(view.completed[0]).toMatchObject({ done: true, overdue: false, dueLabel: 'Yesterday' });
	});

	it('includes the assignee only when asked, with an initial for the avatar', () => {
		const list = { open: [item('x')], completed: [], hasMoreCompleted: false };
		expect(buildListView(list, opts).sections[0].rows[0].assignee).toEqual({
			displayName: 'sam',
			initial: 'S'
		});
		expect(
			buildListView(list, { ...opts, showAssignee: false }).sections[0].rows[0].assignee
		).toBeNull();
	});
});

describe('pickLocale', () => {
	it.each([
		['en-GB,en;q=0.9', 'en-GB'],
		['fr-CA;q=0.8, de', 'de'], // de has the implicit q=1
		['*', 'en-US'],
		[null, 'en-US'],
		['@@invalid@@, es', 'es'],
		['de;q=0.1, en-GB;q=0.9', 'en-GB'], // q-weights win over header order
		['fr;q=0, es', 'es'], // q=0 means "not acceptable"
		['en-US-u-ca-islamic-nu-arab', 'en-US'] // no calendar or numbering overrides
	])('%j → %s', (header, locale) => {
		expect(pickLocale(header)).toBe(locale);
	});
});
