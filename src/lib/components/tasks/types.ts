import type { TaskDetailView } from '#lib/server/tasks/detail-view.ts';

/** What /tasks/[id] loads; also stored in history state for the list's drawer. */
export type TaskPageData = {
	task: TaskDetailView;
	options: {
		members: { id: string; displayName: string }[];
		categories: { id: string; name: string; color: string }[];
		statuses: { id: string; name: string }[];
	};
};

/** What the task form actions return on failure. */
export type TaskFormResult = {
	values?: Record<string, string | undefined>;
	errors?: Record<string, string | undefined>;
	message?: string;
	conflict?: boolean;
	/** Set by the comment actions, so their errors show by the comments. */
	form?: 'comment';
	/** The comment an edit or delete failed for. */
	commentId?: string;
};
