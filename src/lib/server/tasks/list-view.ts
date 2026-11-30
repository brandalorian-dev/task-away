/**
 * Turns a TaskList into what the list page renders (M1 plan §5): open tasks grouped by due
 * bucket in the household time zone, pre-formatted due labels, and completed tasks last.
 * Pure (no I/O) so it can be unit-tested with a fixed clock.
 */
import { dueBucket, formatDue, type DueBucket } from '#lib/server/due-date.ts';
import type { TaskList, TaskListItem } from './service.ts';

export type TaskRow = {
	id: string;
	name: string;
	version: number;
	dueLabel: string;
	overdue: boolean;
	done: boolean;
	canToggle: boolean;
	category: { name: string; color: string } | null;
	/** Omitted when the viewer only ever sees their own tasks. */
	assignee: { displayName: string; initial: string } | null;
};

export type ListSection = { key: DueBucket; title: string; rows: TaskRow[] };

export const SECTION_TITLES: Record<DueBucket, string> = {
	overdue: 'Overdue',
	today: 'Today',
	tomorrow: 'Tomorrow',
	'this-week': 'This week',
	later: 'Later',
	none: 'No due date'
};

const ORDER: DueBucket[] = ['overdue', 'today', 'tomorrow', 'this-week', 'later', 'none'];

export type ListViewOptions = {
	timeZone: string;
	locale: string;
	now: Date;
	showAssignee: boolean;
};

function toRow(item: TaskListItem, opts: ListViewOptions, overdue: boolean): TaskRow {
	return {
		id: item.id,
		name: item.name,
		version: item.version,
		dueLabel: formatDue(item, opts.timeZone, opts.locale, opts.now),
		overdue,
		done: item.closedAt !== null,
		canToggle: item.permissions.editStatus,
		category: item.category ? { name: item.category.name, color: item.category.color } : null,
		assignee: opts.showAssignee
			? {
					displayName: item.assignee.displayName,
					initial: item.assignee.displayName.trim().charAt(0).toUpperCase() || '?'
				}
			: null
	};
}

export function buildListView(
	list: TaskList,
	opts: ListViewOptions
): { sections: ListSection[]; completed: TaskRow[] } {
	const buckets = new Map<DueBucket, TaskRow[]>();
	for (const item of list.open) {
		const bucket = dueBucket(item.dueAt, opts.timeZone, opts.now);
		const rows = buckets.get(bucket) ?? [];
		rows.push(toRow(item, opts, bucket === 'overdue'));
		buckets.set(bucket, rows);
	}
	return {
		sections: ORDER.filter((key) => buckets.has(key)).map((key) => ({
			key,
			title: SECTION_TITLES[key],
			rows: buckets.get(key)!
		})),
		completed: list.completed.map((item) => toRow(item, opts, false))
	};
}

/** First supported locale from an Accept-Language header, for date labels. */
export function pickLocale(acceptLanguage: string | null): string {
	for (const part of (acceptLanguage ?? '').split(',')) {
		const tag = part.split(';')[0].trim();
		if (!tag || tag === '*') continue;
		try {
			const [supported] = Intl.DateTimeFormat.supportedLocalesOf(tag);
			if (supported) return supported;
		} catch {
			// Malformed tag: try the next one.
		}
	}
	return 'en-US';
}
