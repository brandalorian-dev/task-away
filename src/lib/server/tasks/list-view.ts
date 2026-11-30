/**
 * Turns a TaskList into what the list page renders (M1 plan §5): open tasks grouped by due
 * bucket in the household time zone, pre-formatted due labels, and completed tasks last.
 * Pure (no I/O) so it can be unit-tested with a fixed clock.
 */
import { dueBucket, formatDue, type DueBucket } from '#lib/server/due-date.ts';
import { initialOf } from '#lib/shared/text.ts';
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
					initial: initialOf(item.assignee.displayName)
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

/**
 * Best supported locale from an Accept-Language header, honoring q-weights. Unicode extensions
 * (e.g. `-u-ca-islamic`) are stripped so a header can't switch the calendar or numbering system.
 */
export function pickLocale(acceptLanguage: string | null): string {
	const candidates = (acceptLanguage ?? '')
		.split(',')
		.map((part, index) => {
			const [tag, ...params] = part.split(';').map((p) => p.trim());
			const q = params.find((p) => p.startsWith('q='));
			const weight = q ? Number(q.slice(2)) : 1;
			return { tag, weight: Number.isFinite(weight) ? weight : 0, index };
		})
		.filter((c) => c.tag && c.tag !== '*' && c.weight > 0)
		.sort((a, b) => b.weight - a.weight || a.index - b.index);

	for (const { tag } of candidates) {
		try {
			const base = new Intl.Locale(tag).baseName;
			const [supported] = Intl.DateTimeFormat.supportedLocalesOf(base);
			if (supported) return supported;
		} catch {
			// Malformed tag: try the next one.
		}
	}
	return 'en-US';
}

/** Far beyond any household's history; keeps the offset a sane integer. */
export const MAX_PAGE = 100_000;

/** Whole page number from 1 to MAX_PAGE; anything else (NaN, Infinity, 2.5, 1e20) means 1. */
export function parsePage(value: string | null): number {
	const n = Number(value);
	return Number.isSafeInteger(n) && n >= 1 && n <= MAX_PAGE ? n : 1;
}
