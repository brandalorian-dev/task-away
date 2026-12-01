import { describe, expect, it } from 'vitest';
import { describeHistory } from './detail-view.ts';
import type { TimelineEntry } from './service.ts';

const opts = { timeZone: 'America/Chicago', locale: 'en-US' };
const pat = { id: 'u-pat', displayName: 'Pat' };
const names = {
	users: { 'u-pat': 'Pat', 'u-sam': 'Sam', 'u-robin': 'Robin' },
	categories: { 'c-chores': 'Chores', 'c-school': 'School' },
	statuses: { 's-todo': 'To Do', 's-done': 'Done' }
};

let nextId = 1;
function entry(type: TimelineEntry['type'], payload: Record<string, unknown>): TimelineEntry {
	return { id: nextId++, type, actor: pat, payload, createdAt: new Date('2026-12-01T15:00:00Z') };
}
const lines = (timeline: TimelineEntry[]) =>
	describeHistory(timeline, names, opts).map((h) => h.lines);

describe('describeHistory', () => {
	it('describes creation, naming who it was for when that is someone else', () => {
		expect(
			lines([
				entry('task.created', { assigneeId: 'u-sam', dueHasTime: false }),
				entry('task.created', { assigneeId: 'u-pat', dueHasTime: false })
			])
		).toEqual([['created this task for Sam'], ['created this task']]);
	});

	it('describes each changed field with resolved names', () => {
		expect(
			lines([
				entry('task.updated', {
					changes: {
						name: ['Trash', 'Take out trash'],
						statusId: ['s-todo', 's-done'],
						assigneeId: ['u-sam', 'u-robin'],
						categoryId: ['c-chores', 'c-school'],
						description: ['Bins', 'Bins too']
					}
				})
			])
		).toEqual([
			[
				'renamed it from “Trash” to “Take out trash”',
				'changed the status from To Do to Done',
				'reassigned it from Sam to Robin',
				'changed the category from Chores to School',
				'changed the details'
			]
		]);
	});

	it('handles setting and clearing optional values', () => {
		expect(
			lines([
				entry('task.updated', { changes: { categoryId: [null, 'c-chores'] } }),
				entry('task.updated', { changes: { categoryId: ['c-chores', null] } }),
				entry('task.updated', { changes: { dueAt: ['2026-12-06T05:59:00.000Z', null] } }),
				entry('task.updated', { changes: { description: ['', 'Bins too'] } }),
				entry('task.updated', { changes: { description: ['Bins too', ''] } })
			])
		).toEqual([
			['set the category to Chores'],
			['removed the category Chores'],
			['removed the due date'],
			['added details'],
			['removed the details']
		]);
	});

	it('formats due dates as fixed dates, with a time only when the task had one', () => {
		expect(
			lines([
				entry('task.created', { assigneeId: 'u-pat', dueHasTime: false }),
				// Date-only: stored as 23:59 local.
				entry('task.updated', { changes: { dueAt: [null, '2026-12-06T05:59:00.000Z'] } }),
				entry('task.updated', {
					changes: {
						dueAt: ['2026-12-06T05:59:00.000Z', '2026-12-05T23:30:00.000Z'],
						dueHasTime: [false, true]
					}
				}),
				entry('task.updated', { changes: { dueHasTime: [true, false] } })
			]).slice(1)
		).toEqual([
			['set the due date to Dec 5, 2026'],
			['changed the due date from Dec 5, 2026 to Dec 5, 2026, 5:30 PM'],
			['removed the due time']
		]);
	});

	it('describes deletes, restores, and comment events, and falls back for unknown IDs', () => {
		expect(
			lines([
				entry('task.deleted', {}),
				entry('task.restored', {}),
				entry('comment.added', { commentId: 'x' }),
				entry('comment.edited', { commentId: 'x' }),
				entry('comment.deleted', { commentId: 'x' }),
				entry('task.updated', { changes: { assigneeId: ['u-gone', 'u-sam'] } }),
				entry('task.updated', { changes: {} })
			])
		).toEqual([
			['deleted this task'],
			['restored this task'],
			['added a comment'],
			['edited a comment'],
			['deleted a comment'],
			['reassigned it from someone to Sam'],
			['made changes']
		]);
	});
});

describe('describeHistory across time zone changes (review fix)', () => {
	it('draws date-only values in the zone they were written in', () => {
		// Dec 7 23:59 in Los Angeles is Dec 8 07:59 UTC: in Berlin that instant is Dec 8.
		const setInLA = entry('task.updated', {
			changes: { dueAt: [null, '2026-12-08T07:59:00.000Z'] },
			timeZone: 'America/Los_Angeles'
		});
		expect(
			describeHistory([setInLA], names, { timeZone: 'Europe/Berlin', locale: 'en-US' })[0].lines
		).toEqual(['set the due date to Dec 7, 2026']);
	});

	it('describes a household time zone change and the date it kept', () => {
		const moved = entry('task.updated', {
			changes: { dueAt: ['2026-12-08T07:59:00.000Z', '2026-12-07T22:59:00.000Z'] },
			timeZoneChange: { from: 'America/Los_Angeles', to: 'Europe/Berlin' }
		});
		expect(lines([moved])).toEqual([
			[
				'changed the household time zone from America/Los_Angeles to Europe/Berlin; the due date stays Dec 7, 2026'
			]
		]);
	});
});
