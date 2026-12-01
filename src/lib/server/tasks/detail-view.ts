/**
 * Turns a TaskDetail into what the task page and drawer render. Pure (no I/O). Comments and the
 * history timeline are added in M1.8.
 */
import { dueBucket, formatDue, toDueFields, type DueFields } from '#lib/server/due-date.ts';
import type { TaskDetail, TaskPermissions } from './service.ts';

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
};

export function buildDetailView(
	detail: TaskDetail,
	opts: { timeZone: string; locale: string; now: Date }
): TaskDetailView {
	const done = detail.closedAt !== null;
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
		permissions: detail.permissions
	};
}
