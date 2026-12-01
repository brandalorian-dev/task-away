/**
 * The single source of truth for authorization (project plan §4.2 / §4.3, M1 plan §4.5).
 *
 * Every route, action, and UI affordance must ask `can()` rather than checking access levels
 * inline, so that changes to the permission model only touch this module and its tests.
 *
 * M1-D14: accounts are Admin, Member, or Supervised. An account's *scope* is itself plus everyone
 * it oversees (everyone, for an Admin). Admins act on anything; Members act on tasks assigned to
 * someone in their scope; Supervised accounts follow the original child rules (D12–D15).
 */
import type { AccessLevel } from '#lib/server/db/schema.ts';

export type Actor = {
	id: string;
	accessLevel: AccessLevel;
	/**
	 * IDs of the accounts this actor oversees (stored links only; Admins oversee everyone
	 * implicitly). Missing means nobody, the safe default: an actor built without loading its
	 * links can never see more than its own tasks.
	 */
	oversees?: ReadonlySet<string>;
};

/** The parts of a task that authorization depends on. */
export type TaskRef = {
	/** Who created/assigned the task. Someone creating a task for themselves is its assigner. */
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
	/** Propose changes to restricted fields for an overseer to approve. */
	| 'task:request-change'
	| 'task:review-change-request'
	/** Approve or send back a task awaiting verification. */
	| 'task:verify';

/** Actions not tied to a specific task. */
export type GlobalAction =
	/** See (and assign to) people other than yourself: lists show the Who filter and pickers. */
	| 'task:view-others'
	| 'category:create'
	| 'category:manage'
	| 'user:manage'
	| 'status:manage'
	| 'household:manage';

/** Actions on a comment. The actor must also be able to see the comment's task. */
export type CommentAction = 'comment:edit' | 'comment:delete';
export type CommentRef = { authorId: string };

export type PolicyCheck =
	/** Create a task for, or reassign a task to, `assigneeId`. */
	| { action: 'task:create' | 'task:assign-to'; assigneeId: string }
	| { action: TaskAction; task: TaskRef }
	| { action: CommentAction; comment: CommentRef; task: TaskRef }
	| { action: GlobalAction };

const isAdmin = (actor: Actor) => actor.accessLevel === 'admin';

/**
 * Whether an account's stored oversight links matter: only Members oversee through links (Admins
 * oversee everyone implicitly; Supervised accounts oversee nobody). Sessions load links only then.
 */
export function usesOversightLinks(accessLevel: AccessLevel): boolean {
	return accessLevel === 'member';
}

/** Whether the actor oversees `userId` (Admins oversee everyone; nobody oversees themselves). */
export function oversees(actor: Actor, userId: string): boolean {
	if (userId === actor.id) return false;
	return isAdmin(actor) || (usesOversightLinks(actor.accessLevel) && !!actor.oversees?.has(userId));
}

/** Whether `userId` is in the actor's scope: themselves or someone they oversee. */
export function inScope(actor: Actor, userId: string): boolean {
	return userId === actor.id || oversees(actor, userId);
}

/**
 * Whose tasks the actor may see, for filtering queries: everyone, or a list of user IDs. Kept
 * here so list queries and `can()` can't drift apart.
 */
export function taskScope(actor: Actor): { all: true } | { all: false; userIds: string[] } {
	if (isAdmin(actor)) return { all: true };
	const others = usesOversightLinks(actor.accessLevel) ? [...(actor.oversees ?? [])] : [];
	return { all: false, userIds: [actor.id, ...others.filter((id) => id !== actor.id)] };
}

export function can(actor: Actor, check: PolicyCheck): boolean {
	// M1-D9: only the author edits a comment; the author or an overseer of the task's assignee
	// (any Admin) may delete it.
	if (check.action === 'comment:edit' || check.action === 'comment:delete') {
		if (!can(actor, { action: 'task:view', task: check.task })) return false;
		const isAuthor = check.comment.authorId === actor.id;
		if (check.action === 'comment:edit') return isAuthor;
		return isAuthor || isAdmin(actor) || oversees(actor, check.task.assigneeId);
	}

	// D2 / M1-D14: Admins act on any task and manage the household.
	if (isAdmin(actor)) {
		// They edit restricted fields directly; change requests are only for Supervised accounts.
		return check.action !== 'task:request-change';
	}

	switch (check.action) {
		// D2: Supervised accounts create tasks for themselves only; Members within their scope.
		case 'task:create':
		case 'task:assign-to':
			return inScope(actor, check.assigneeId);

		// D14: everyone may create categories, but only Admins rename/archive them.
		case 'category:create':
			return true;

		case 'task:view-others':
			return actor.accessLevel === 'member' && (actor.oversees?.size ?? 0) > 0;

		case 'category:manage':
		case 'user:manage':
		case 'status:manage':
		case 'household:manage':
			return false;
	}

	const { task } = check;
	if (actor.accessLevel === 'member') {
		const assigneeInScope = inScope(actor, task.assigneeId);
		switch (check.action) {
			case 'task:view':
			case 'task:comment':
			case 'task:edit-details':
			case 'task:edit-status':
			case 'task:edit-category':
			case 'task:edit-assignment': // the new assignee is checked with 'task:assign-to'
			case 'task:delete':
				return assigneeInScope;
			// Members edit their own and overseen tasks directly.
			case 'task:request-change':
				return false;
			// Someone else must approve a Member's own work.
			case 'task:review-change-request':
			case 'task:verify':
				return oversees(actor, task.assigneeId);
		}
	}

	// Supervised: the original child rules.
	const isAssignee = task.assigneeId === actor.id;
	const isSelfCreated = isAssignee && task.assignerId === actor.id;

	switch (check.action) {
		// D12: only their own tasks.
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
