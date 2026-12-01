/**
 * Turns a TaskDetail into what the task page and drawer render: fields, comments, and a
 * readable history. Pure (no I/O); names were resolved by the service.
 */
import {
	dueBucket,
	formatDue,
	formatDueAbsolute,
	toDueFields,
	type DueFields
} from '#lib/server/due-date.ts';
import { linkify, type TextPart } from '#lib/shared/text.ts';
import type { TaskDetail, TaskPermissions, TimelineEntry } from './service.ts';

export type CommentItem = {
	id: string;
	authorName: string;
	/** The body split into text and links (M1-D9); empty when deleted. */
	parts: TextPart[];
	/** The raw body, for the edit box. */
	body: string;
	whenLabel: string;
	whenIso: string;
	edited: boolean;
	deleted: boolean;
	canEdit: boolean;
	canDelete: boolean;
};

export type HistoryItem = {
	id: number;
	actorName: string;
	/** One or more things the actor did, e.g. "changed the status from To Do to Done". */
	lines: string[];
	whenLabel: string;
	whenIso: string;
};

export type TaskDetailView = {
	id: string;
	name: string;
	description: string;
	version: number;
	status: { id: string; name: string; kind: 'open' | 'active' | 'done' };
	category: { id: string; name: string; color: string } | null;
	assignee: { id: string; displayName: string };
	createdBy: { id: string; displayName: string };
	due: DueFields;
	dueLabel: string;
	overdue: boolean;
	done: boolean;
	createdLabel: string;
	permissions: TaskPermissions;
	comments: CommentItem[];
	/** Newest first. */
	history: HistoryItem[];
};

export function buildDetailView(
	detail: TaskDetail,
	opts: { timeZone: string; locale: string; now: Date }
): TaskDetailView {
	const done = detail.closedAt !== null;
	const when = new Intl.DateTimeFormat(opts.locale, {
		timeZone: opts.timeZone,
		dateStyle: 'medium',
		timeStyle: 'short'
	});
	return {
		id: detail.id,
		name: detail.name,
		description: detail.description,
		version: detail.version,
		status: detail.status,
		category: detail.category,
		assignee: detail.assignee,
		createdBy: detail.assigner,
		due: toDueFields(detail, opts.timeZone),
		dueLabel: formatDue(detail, opts.timeZone, opts.locale, opts.now),
		overdue: !done && dueBucket(detail.dueAt, opts.timeZone, opts.now) === 'overdue',
		done,
		createdLabel: new Intl.DateTimeFormat(opts.locale, {
			timeZone: opts.timeZone,
			dateStyle: 'medium'
		}).format(detail.createdAt),
		permissions: detail.permissions,
		comments: detail.comments.map((c) => ({
			id: c.id,
			authorName: c.author.displayName,
			parts: c.deleted ? [] : linkify(c.body),
			body: c.body,
			whenLabel: when.format(c.createdAt),
			whenIso: c.createdAt.toISOString(),
			edited: c.editedAt !== null,
			deleted: c.deleted,
			canEdit: c.canEdit,
			canDelete: c.canDelete
		})),
		history: describeHistory(detail.timeline, detail.names, opts)
			.map((item) => ({ ...item, whenLabel: when.format(new Date(item.whenIso)) }))
			.reverse()
	};
}

type Names = TaskDetail['names'];

/**
 * Turns stored events into sentences, oldest first. Payloads hold IDs and raw values; whether a
 * due date had a time is replayed from earlier events, since an update only records what changed.
 */
export function describeHistory(
	timeline: TimelineEntry[],
	names: Names,
	opts: { timeZone: string; locale: string }
): Omit<HistoryItem, 'whenLabel'>[] {
	let dueHasTime = false;
	const name = (map: Record<string, string>, id: unknown, fallback: string) =>
		typeof id === 'string' ? (map[id] ?? fallback) : fallback;
	/**
	 * A due value from an event. Timed values are instants, shown in the household's current zone.
	 * Date-only values are 23:59 in the zone the event was written in (recorded since M1.9), so
	 * they are drawn in that zone and keep their date after a household time zone change.
	 */
	const due = (value: unknown, hasTime: boolean, zone: string) =>
		typeof value === 'string'
			? formatDueAbsolute(
					{ dueAt: new Date(value), dueHasTime: hasTime },
					hasTime ? opts.timeZone : zone,
					opts.locale
				)
			: '';

	return timeline.map((entry) => {
		const p = entry.payload;
		const lines: string[] = [];
		const zone = typeof p.timeZone === 'string' ? p.timeZone : opts.timeZone;
		switch (entry.type) {
			case 'task.created': {
				dueHasTime = p.dueHasTime === true;
				const forWhom =
					p.assigneeId && p.assigneeId !== entry.actor.id
						? ` for ${name(names.users, p.assigneeId, 'someone')}`
						: '';
				lines.push(`created this task${forWhom}`);
				break;
			}
			case 'task.updated': {
				const changes = (p.changes ?? {}) as Record<string, [unknown, unknown]>;
				const tzChange = p.timeZoneChange as { from?: unknown; to?: unknown } | undefined;
				if (tzChange && typeof tzChange.from === 'string' && typeof tzChange.to === 'string') {
					const date = due(changes.dueAt?.[1], false, tzChange.to);
					lines.push(
						`changed the household time zone from ${tzChange.from} to ${tzChange.to}; the due date stays ${date}`
					);
					break;
				}
				const prevHasTime = dueHasTime;
				if (changes.dueHasTime) dueHasTime = changes.dueHasTime[1] === true;
				for (const [field, [from, to]] of Object.entries(changes)) {
					const line = describeChange(field, from, to);
					if (line) lines.push(line);
				}
				function describeChange(field: string, from: unknown, to: unknown): string | null {
					switch (field) {
						case 'name':
							return `renamed it from “${String(from)}” to “${String(to)}”`;
						case 'description':
							if (!from) return 'added details';
							return to ? 'changed the details' : 'removed the details';
						case 'statusId':
							return `changed the status from ${name(names.statuses, from, 'unknown')} to ${name(names.statuses, to, 'unknown')}`;
						case 'assigneeId':
							return `reassigned it from ${name(names.users, from, 'someone')} to ${name(names.users, to, 'someone')}`;
						case 'categoryId':
							if (!from) return `set the category to ${name(names.categories, to, 'unknown')}`;
							if (!to) return `removed the category ${name(names.categories, from, 'unknown')}`;
							return `changed the category from ${name(names.categories, from, 'unknown')} to ${name(names.categories, to, 'unknown')}`;
						case 'dueAt':
							if (!from) return `set the due date to ${due(to, dueHasTime, zone)}`;
							if (!to) return 'removed the due date';
							return `changed the due date from ${due(from, prevHasTime, zone)} to ${due(to, dueHasTime, zone)}`;
						case 'dueHasTime':
							// Covered by dueAt when both change; alone, only the time was added or removed.
							if (changes.dueAt) return null;
							return to ? 'added a due time' : 'removed the due time';
						default:
							return null;
					}
				}
				if (lines.length === 0) lines.push('made changes');
				break;
			}
			case 'task.deleted':
				lines.push('deleted this task');
				break;
			case 'task.restored':
				lines.push('restored this task');
				break;
			case 'comment.added':
				lines.push('added a comment');
				break;
			case 'comment.edited':
				lines.push('edited a comment');
				break;
			case 'comment.deleted':
				lines.push('deleted a comment');
				break;
		}
		return {
			id: entry.id,
			actorName: entry.actor.displayName,
			lines,
			whenIso: entry.createdAt.toISOString()
		};
	});
}
