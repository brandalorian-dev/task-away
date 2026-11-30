/**
 * The single source of truth for authorization (project plan §4.2 / §4.3).
 *
 * Every route, action, and UI affordance must ask `can()` rather than checking roles inline,
 * so that changes to the permission model only touch this module and its tests.
 */
import type { UserRole } from '#lib/server/db/schema.ts';

export type Actor = { id: string; role: UserRole };

/** The parts of a task that authorization depends on. */
export type TaskRef = {
	/** Who created/assigned the task. A child creating a task for themselves is its assigner. */
	assignerId: string;
	assigneeId: string;
};

/** Actions on an existing task. */
export type TaskAction =
	| 'task:view'
	/** Edit name, description, or due date. */
	| 'task:edit-details'
	| 'task:edit-status'
	| 'task:edit-category'
	/** Change the assignee or the requires-verification flag. */
	| 'task:edit-assignment'
	| 'task:comment'
	| 'task:delete'
	/** Propose changes to restricted fields for a parent to approve. */
	| 'task:request-change'
	| 'task:review-change-request'
	/** Approve or send back a task awaiting verification. */
	| 'task:verify';

/** Actions not tied to a specific task. */
export type GlobalAction =
	| 'task:view-all'
	| 'category:create'
	| 'category:manage'
	| 'user:manage'
	| 'status:manage'
	| 'household:manage';

/** Actions on a comment. The actor must also be able to see the comment's task. */
export type CommentAction = 'comment:edit' | 'comment:delete';
export type CommentRef = { authorId: string };

export type PolicyCheck =
	| { action: 'task:create'; assigneeId: string }
	| { action: TaskAction; task: TaskRef }
	| { action: CommentAction; comment: CommentRef; task: TaskRef }
	| { action: GlobalAction };

const isParent = (actor: Actor) => actor.role === 'parent';

export function can(actor: Actor, check: PolicyCheck): boolean {
	// M1-D9: only the author edits a comment; the author or any parent may delete it.
	if (check.action === 'comment:edit' || check.action === 'comment:delete') {
		if (!can(actor, { action: 'task:view', task: check.task })) return false;
		const isAuthor = check.comment.authorId === actor.id;
		return check.action === 'comment:edit' ? isAuthor : isAuthor || isParent(actor);
	}

	// D2: any parent can act on any task and manage the household.
	if (isParent(actor)) {
		// Parents edit restricted fields directly; change requests are only for children.
		return check.action !== 'task:request-change';
	}

	switch (check.action) {
		// D2: children create tasks for themselves only.
		case 'task:create':
			return check.assigneeId === actor.id;

		// D14: children may create categories, but not rename/archive them.
		case 'category:create':
			return true;

		case 'task:view-all':
		case 'category:manage':
		case 'user:manage':
		case 'status:manage':
		case 'household:manage':
			return false;
	}

	const { task } = check;
	const isAssignee = task.assigneeId === actor.id;
	const isSelfCreated = isAssignee && task.assignerId === actor.id;

	switch (check.action) {
		// D12: children only see their own tasks.
		case 'task:view':
		case 'task:comment':
		case 'task:edit-category': // D14
		case 'task:edit-status': // D15 (closing is subject to verification; enforced in the status flow)
			return isAssignee;

		// D13: free edits on self-created tasks; otherwise a change request.
		case 'task:edit-details':
			return isSelfCreated;
		case 'task:request-change':
			return isAssignee && !isSelfCreated;

		case 'task:edit-assignment':
		case 'task:delete':
		case 'task:review-change-request':
		case 'task:verify':
			return false;
	}
}

/** Throws-style helper for server code paths. */
export class ForbiddenError extends Error {
	constructor(check: PolicyCheck) {
		super(`Forbidden: ${check.action}`);
		this.name = 'ForbiddenError';
	}
}

export function assertCan(actor: Actor, check: PolicyCheck): void {
	if (!can(actor, check)) throw new ForbiddenError(check);
}
