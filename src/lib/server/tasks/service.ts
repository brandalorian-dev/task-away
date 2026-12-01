/**
 * Task service (M1 plan §4.1). All task reads and writes go through here; routes only parse input
 * and render results. Every mutation runs in one transaction that locks the task, checks
 * permissions per changed field, enforces the version (M1-D3), and writes the activity history.
 */
import {
	and,
	asc,
	desc,
	eq,
	gte,
	inArray,
	isNotNull,
	isNull,
	or,
	sql,
	type SQL
} from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { db, type Tx } from '#lib/server/db/index.ts';
import { createCategory } from '#lib/server/categories.ts';
import {
	category,
	comment,
	status,
	task,
	taskEvent,
	user,
	type Task,
	type TaskEventType
} from '#lib/server/db/schema.ts';
import { dueFieldsSchema, startOfLocalDay, toDue, type DueFields } from '#lib/server/due-date.ts';
import {
	CommentNotFoundError,
	ConflictError,
	NotFoundError,
	ValidationError
} from '#lib/server/errors.ts';
import { getHousehold } from '#lib/server/household.ts';
import {
	assertCan,
	can,
	taskScope,
	type Actor,
	type TaskAction,
	type TaskRef
} from '#lib/server/policy/index.ts';
import { commentBody, isUuid, parseOrThrow, taskDescription, taskName } from './validation.ts';

// ---------------------------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------------------------

export type NewTask = {
	name: string;
	description?: string;
	/** Defaults to the actor. Children may only assign themselves (D2). */
	assigneeId?: string | null;
	categoryId?: string | null;
	/** Creates this category (in the same transaction) and uses it instead of `categoryId`. */
	newCategoryName?: string;
	due?: DueFields;
};

/** Only the fields present are considered; unchanged values are ignored. */
export type TaskPatch = {
	name?: string;
	description?: string;
	statusId?: string;
	categoryId?: string | null;
	/** Creates this category (in the same transaction) and uses it instead of `categoryId`. */
	newCategoryName?: string;
	assigneeId?: string;
	due?: DueFields;
};

/** §4.2: which policy action each patch field needs. */
export const PATCH_ACTIONS: Record<keyof TaskPatch, TaskAction> = {
	name: 'task:edit-details',
	description: 'task:edit-details',
	due: 'task:edit-details',
	statusId: 'task:edit-status',
	categoryId: 'task:edit-category',
	newCategoryName: 'task:edit-category',
	assigneeId: 'task:edit-assignment'
};

export type TaskPermissions = Record<
	'editDetails' | 'editStatus' | 'editCategory' | 'editAssignment' | 'comment' | 'delete',
	boolean
>;

export type TaskListItem = {
	id: string;
	name: string;
	dueAt: Date | null;
	dueHasTime: boolean;
	closedAt: Date | null;
	version: number;
	status: { id: string; name: string; kind: 'open' | 'active' | 'done' };
	category: { id: string; name: string; color: string } | null;
	assignee: { id: string; displayName: string };
	permissions: Pick<TaskPermissions, 'editStatus'>;
};

export type TaskFilters = {
	assigneeId?: string;
	categoryId?: string;
	statusId?: string;
	/** 'today' (default): open tasks plus those completed today (M1-D12). 'all': older ones too. */
	completed?: 'today' | 'all';
	/** Page size for completed tasks when `completed` is 'all'. */
	completedLimit?: number;
	completedOffset?: number;
};

export type TaskList = {
	open: TaskListItem[];
	completed: TaskListItem[];
	hasMoreCompleted: boolean;
};

export type TimelineEntry = {
	id: number;
	type: TaskEventType;
	actor: { id: string; displayName: string };
	payload: Record<string, unknown>;
	createdAt: Date;
};

export type CommentView = {
	id: string;
	author: { id: string; displayName: string };
	/** Empty for deleted comments. */
	body: string;
	createdAt: Date;
	editedAt: Date | null;
	deleted: boolean;
	canEdit: boolean;
	canDelete: boolean;
};

export type TaskDetail = TaskListItem & {
	description: string;
	assigner: { id: string; displayName: string };
	createdAt: Date;
	updatedAt: Date;
	permissions: TaskPermissions;
	comments: CommentView[];
	timeline: TimelineEntry[];
	/** Display names for IDs referenced by timeline payloads. */
	names: {
		users: Record<string, string>;
		categories: Record<string, string>;
		statuses: Record<string, string>;
	};
};

// ---------------------------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------------------------

async function householdTimeZone(): Promise<string> {
	const household = await getHousehold();
	if (!household) throw new Error('Household not set up');
	return household.timeZone;
}

const ref = (t: Pick<Task, 'assignerId' | 'assigneeId'>): TaskRef => ({
	assignerId: t.assignerId,
	assigneeId: t.assigneeId
});

export function permissionsFor(actor: Actor, t: TaskRef): TaskPermissions {
	return {
		editDetails: can(actor, { action: 'task:edit-details', task: t }),
		editStatus: can(actor, { action: 'task:edit-status', task: t }),
		editCategory: can(actor, { action: 'task:edit-category', task: t }),
		editAssignment: can(actor, { action: 'task:edit-assignment', task: t }),
		comment: can(actor, { action: 'task:comment', task: t }),
		delete: can(actor, { action: 'task:delete', task: t })
	};
}

/**
 * Loads a task the actor may see, optionally locking it. Missing, deleted (unless
 * `includeDeleted`), and invisible tasks all raise NotFoundError, so children can't probe for
 * siblings' tasks (D12).
 */
async function loadVisibleTask(
	tx: Tx | typeof db,
	actor: Actor,
	taskId: string,
	options: { forUpdate?: boolean; includeDeleted?: boolean } = {}
): Promise<Task> {
	if (!isUuid(taskId)) throw new NotFoundError('Task not found');
	const where = options.includeDeleted
		? eq(task.id, taskId)
		: and(eq(task.id, taskId), isNull(task.deletedAt));
	const query = tx.select().from(task).where(where);
	const [row] = options.forUpdate ? await query.for('update') : await query;
	if (!row || !can(actor, { action: 'task:view', task: ref(row) })) {
		throw new NotFoundError('Task not found');
	}
	return row;
}

async function assertAssignable(tx: Tx, assigneeId: string): Promise<void> {
	if (!isUuid(assigneeId))
		throw new ValidationError({ assigneeId: 'Choose someone in the family.' });
	const [row] = await tx
		.select({ id: user.id })
		.from(user)
		.where(and(eq(user.id, assigneeId), eq(user.isActive, true)));
	if (!row) throw new ValidationError({ assigneeId: 'Choose someone in the family.' });
}

async function assertActiveCategory(tx: Tx, categoryId: string): Promise<void> {
	if (!isUuid(categoryId))
		throw new ValidationError({ categoryId: 'Choose an existing category.' });
	const [row] = await tx
		.select({ id: category.id })
		.from(category)
		.where(and(eq(category.id, categoryId), eq(category.isArchived, false)));
	if (!row) throw new ValidationError({ categoryId: 'Choose an existing category.' });
}

/** Creates a category as part of a task save; a bad or duplicate name is a `newCategoryName` error. */
async function createCategoryFor(tx: Tx, actor: Actor, name: string): Promise<string> {
	try {
		return (await createCategory(actor, { name }, tx)).id;
	} catch (e) {
		if (e instanceof ValidationError) throw new ValidationError({ newCategoryName: e.fields.name });
		throw e;
	}
}

async function loadStatus(tx: Tx, statusId: string) {
	if (!isUuid(statusId)) throw new ValidationError({ statusId: 'Choose a valid status.' });
	const [row] = await tx
		.select()
		.from(status)
		.where(and(eq(status.id, statusId), eq(status.isArchived, false)));
	if (!row) throw new ValidationError({ statusId: 'Choose a valid status.' });
	return row;
}

/**
 * The usable default status. If it has been archived (status editing arrives in M4 and must
 * prevent this), fall back to the first open status so creating and reopening never fail.
 */
async function resolveDefaultStatus(executor: Tx | typeof db) {
	const [row] = await executor
		.select()
		.from(status)
		.where(
			and(eq(status.isArchived, false), or(eq(status.isDefault, true), eq(status.kind, 'open')))
		)
		.orderBy(desc(status.isDefault), asc(status.sortOrder), asc(status.id))
		.limit(1);
	if (!row) throw new Error('No usable default status configured');
	return row;
}

/** JSON-safe value for event payloads. */
const toJson = (v: unknown) => (v instanceof Date ? v.toISOString() : v);

async function recordEvent(
	tx: Tx,
	taskId: string,
	actorId: string,
	type: TaskEventType,
	payload: Record<string, unknown> = {}
): Promise<void> {
	await tx.insert(taskEvent).values({ taskId, actorId, type, payload });
}

// ---------------------------------------------------------------------------------------------
// Tasks
// ---------------------------------------------------------------------------------------------

export async function createTask(actor: Actor, input: NewTask): Promise<Task> {
	const name = parseOrThrow(taskName, input.name, 'name');
	const description = parseOrThrow(taskDescription, input.description ?? '', 'description');
	// Forms send '' for "not set": no assignee means the actor, no category means none.
	const assigneeId = input.assigneeId || actor.id;
	const newCategoryName = input.newCategoryName?.trim();
	assertCan(actor, { action: 'task:create', assigneeId });
	const timeZone = await householdTimeZone();
	const due = toDue(parseOrThrow(dueFieldsSchema, input.due ?? {}), timeZone);

	return db.transaction(async (tx) => {
		await assertAssignable(tx, assigneeId);
		let categoryId = input.categoryId || null;
		if (newCategoryName) categoryId = await createCategoryFor(tx, actor, newCategoryName);
		else if (categoryId) await assertActiveCategory(tx, categoryId);
		const defaultStatus = await resolveDefaultStatus(tx);

		const [created] = await tx
			.insert(task)
			.values({
				name,
				description,
				statusId: defaultStatus.id,
				categoryId,
				assignerId: actor.id,
				assigneeId,
				dueAt: due.dueAt,
				dueHasTime: due.dueHasTime,
				closedAt: defaultStatus.kind === 'done' ? new Date() : null
			})
			.returning();

		await recordEvent(tx, created.id, actor.id, 'task.created', {
			name: created.name,
			description: created.description,
			statusId: created.statusId,
			categoryId: created.categoryId,
			assigneeId: created.assigneeId,
			dueAt: toJson(created.dueAt),
			dueHasTime: created.dueHasTime,
			// Date-only due dates are 23:59 in this zone; history draws them in it, so a later
			// household time zone change can't shift them to another day.
			timeZone
		});
		return created;
	});
}

export async function updateTask(
	actor: Actor,
	taskId: string,
	expectedVersion: number,
	patch: TaskPatch
): Promise<Task> {
	const timeZone = await householdTimeZone();

	return db.transaction(async (tx) => {
		const current = await loadVisibleTask(tx, actor, taskId, { forUpdate: true });
		if (current.version !== expectedVersion) throw new ConflictError();

		// Work out what actually changes. Forms resubmit every field, so unchanged values (even for
		// fields the actor can't edit) are ignored rather than rejected.
		const set: Partial<typeof task.$inferInsert> = {};
		const changes: Record<string, [unknown, unknown]> = {};
		const touched = new Set<keyof TaskPatch>();
		const change = <K extends keyof Task>(field: K, next: Task[K], via: keyof TaskPatch) => {
			const prev = current[field];
			const same =
				prev instanceof Date || next instanceof Date
					? (prev as Date | null)?.getTime() === (next as Date | null)?.getTime()
					: prev === next;
			if (same) return;
			(set as Record<string, unknown>)[field] = next;
			changes[field] = [toJson(prev), toJson(next)];
			touched.add(via);
		};

		if (patch.name !== undefined)
			change('name', parseOrThrow(taskName, patch.name, 'name'), 'name');
		if (patch.description !== undefined) {
			change(
				'description',
				parseOrThrow(taskDescription, patch.description, 'description'),
				'description'
			);
		}
		if (patch.due !== undefined) {
			const due = toDue(parseOrThrow(dueFieldsSchema, patch.due), timeZone);
			change('dueAt', due.dueAt, 'due');
			change('dueHasTime', due.dueHasTime, 'due');
		}
		if (patch.statusId !== undefined) change('statusId', patch.statusId, 'statusId');
		const newCategoryName = patch.newCategoryName?.trim();
		if (newCategoryName) {
			// Checked before creating anything; the transaction undoes the category if the save fails.
			assertCan(actor, { action: 'task:edit-category', task: ref(current) });
			change('categoryId', await createCategoryFor(tx, actor, newCategoryName), 'categoryId');
		} else if (patch.categoryId !== undefined) {
			change('categoryId', patch.categoryId || null, 'categoryId');
		}
		if (patch.assigneeId !== undefined) change('assigneeId', patch.assigneeId, 'assigneeId');

		// §4.2: one permission check per changed field.
		for (const field of touched) {
			assertCan(actor, { action: PATCH_ACTIONS[field], task: ref(current) });
		}

		if (touched.size === 0) return current;

		// `!== undefined`, not truthiness: '' must be validated (and rejected), never written.
		if (set.statusId !== undefined) {
			const [next, prev] = await Promise.all([
				loadStatus(tx, set.statusId ?? ''),
				tx.select({ kind: status.kind }).from(status).where(eq(status.id, current.statusId))
			]);
			const wasDone = prev[0]?.kind === 'done';
			if (next.kind === 'done' && !wasDone) set.closedAt = new Date();
			if (next.kind !== 'done') set.closedAt = null;
		}
		if (set.categoryId != null) await assertActiveCategory(tx, set.categoryId);
		if (set.assigneeId !== undefined) {
			// M1-D14: Members reassign only within their scope (Admins to anyone).
			assertCan(actor, { action: 'task:assign-to', assigneeId: set.assigneeId });
			await assertAssignable(tx, set.assigneeId);
		}

		const [updated] = await tx
			.update(task)
			.set({ ...set, version: sql`${task.version} + 1` })
			.where(and(eq(task.id, taskId), eq(task.version, expectedVersion)))
			.returning();
		if (!updated) throw new ConflictError();

		await recordEvent(tx, taskId, actor.id, 'task.updated', {
			changes,
			...(changes.dueAt || changes.dueHasTime ? { timeZone } : {})
		});
		return updated;
	});
}

/** Soft delete (M1-D2). */
export async function deleteTask(actor: Actor, taskId: string): Promise<void> {
	await db.transaction(async (tx) => {
		const current = await loadVisibleTask(tx, actor, taskId, { forUpdate: true });
		assertCan(actor, { action: 'task:delete', task: ref(current) });
		await tx
			.update(task)
			.set({ deletedAt: new Date(), version: sql`${task.version} + 1` })
			.where(eq(task.id, taskId));
		await recordEvent(tx, taskId, actor.id, 'task.deleted');
	});
}

/** Undo for a soft delete. */
export async function restoreTask(actor: Actor, taskId: string): Promise<void> {
	await db.transaction(async (tx) => {
		const current = await loadVisibleTask(tx, actor, taskId, {
			forUpdate: true,
			includeDeleted: true
		});
		assertCan(actor, { action: 'task:delete', task: ref(current) });
		if (!current.deletedAt) return;
		await tx
			.update(task)
			.set({ deletedAt: null, version: sql`${task.version} + 1` })
			.where(eq(task.id, taskId));
		await recordEvent(tx, taskId, actor.id, 'task.restored');
	});
}

// ---------------------------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------------------------

const assigneeUser = alias(user, 'assignee');

function listSelect() {
	return db
		.select({
			task,
			status: { id: status.id, name: status.name, kind: status.kind },
			category: { id: category.id, name: category.name, color: category.color },
			assignee: { id: assigneeUser.id, displayName: assigneeUser.displayName }
		})
		.from(task)
		.innerJoin(status, eq(task.statusId, status.id))
		.leftJoin(category, eq(task.categoryId, category.id))
		.innerJoin(assigneeUser, eq(task.assigneeId, assigneeUser.id));
}

type ListRow = Awaited<ReturnType<ReturnType<typeof listSelect>['execute']>>[number];

function toListItem(actor: Actor, row: ListRow): TaskListItem {
	return {
		id: row.task.id,
		name: row.task.name,
		dueAt: row.task.dueAt,
		dueHasTime: row.task.dueHasTime,
		closedAt: row.task.closedAt,
		version: row.task.version,
		status: row.status,
		category: row.category,
		assignee: row.assignee,
		permissions: { editStatus: can(actor, { action: 'task:edit-status', task: ref(row.task) }) }
	};
}

/** Filter on a uuid column; a malformed ID (e.g. from a hand-edited URL) matches nothing. */
function idFilter(
	column: typeof task.assigneeId | typeof task.categoryId | typeof task.statusId,
	id: string
): SQL {
	return isUuid(id) ? eq(column, id) : sql`false`;
}

export async function listTasks(
	actor: Actor,
	filters: TaskFilters = {},
	now = new Date()
): Promise<TaskList> {
	const timeZone = await householdTimeZone();
	const conditions: SQL[] = [isNull(task.deletedAt)];
	// D12 / M1-D14: only tasks assigned to someone in the actor's scope, whatever filters say.
	const scope = taskScope(actor);
	if (!scope.all) conditions.push(inArray(task.assigneeId, scope.userIds));
	if (filters.assigneeId) conditions.push(idFilter(task.assigneeId, filters.assigneeId));
	if (filters.categoryId) conditions.push(idFilter(task.categoryId, filters.categoryId));
	// The status filter narrows open tasks. Completed tasks stay visible regardless (so ticking a
	// task done in a filtered view doesn't make it vanish, M1-D12), unless the filter is itself a
	// done status, in which case it narrows the completed list instead.
	const statusFilter = filters.statusId ? idFilter(task.statusId, filters.statusId) : undefined;
	const filterIsDone =
		filters.statusId !== undefined &&
		isUuid(filters.statusId) &&
		(await db.select({ kind: status.kind }).from(status).where(eq(status.id, filters.statusId)))[0]
			?.kind === 'done';

	const open = await listSelect()
		.where(and(...conditions, isNull(task.closedAt), filterIsDone ? sql`false` : statusFilter))
		.orderBy(sql`${task.dueAt} asc nulls last`, asc(task.createdAt));

	const limit = filters.completedLimit ?? 50;
	const completedConditions = [...conditions, isNotNull(task.closedAt)];
	if (filterIsDone && statusFilter) completedConditions.push(statusFilter);
	if (filters.completed !== 'all') {
		completedConditions.push(gte(task.closedAt, startOfLocalDay(timeZone, now)));
	}
	const completed = await listSelect()
		.where(and(...completedConditions))
		.orderBy(desc(task.closedAt), desc(task.id)) // id breaks ties so pages never overlap
		.limit(limit + 1)
		.offset(filters.completedOffset ?? 0);

	return {
		open: open.map((r) => toListItem(actor, r)),
		completed: completed.slice(0, limit).map((r) => toListItem(actor, r)),
		hasMoreCompleted: completed.length > limit
	};
}

export async function getTask(actor: Actor, taskId: string): Promise<TaskDetail> {
	// One read for the task and its joins, so a concurrent delete can't leave us half a result.
	if (!isUuid(taskId)) throw new NotFoundError('Task not found');
	const [row] = await listSelect().where(and(eq(task.id, taskId), isNull(task.deletedAt)));
	if (!row || !can(actor, { action: 'task:view', task: ref(row.task) })) {
		throw new NotFoundError('Task not found');
	}
	const current = row.task;
	const item = toListItem(actor, row);

	const authorUser = alias(user, 'author');
	const comments = await db
		.select({ comment, author: { id: authorUser.id, displayName: authorUser.displayName } })
		.from(comment)
		.innerJoin(authorUser, eq(comment.authorId, authorUser.id))
		.where(eq(comment.taskId, taskId))
		.orderBy(asc(comment.createdAt));

	const actorUser = alias(user, 'actor');
	const events = await db
		.select({ event: taskEvent, actor: { id: actorUser.id, displayName: actorUser.displayName } })
		.from(taskEvent)
		.innerJoin(actorUser, eq(taskEvent.actorId, actorUser.id))
		.where(eq(taskEvent.taskId, taskId))
		.orderBy(asc(taskEvent.id));

	// Resolve names for IDs mentioned in payloads (assignees, categories, statuses).
	const ids = {
		users: new Set<string>([current.assignerId]),
		categories: new Set<string>(),
		statuses: new Set<string>()
	};
	for (const { event } of events) {
		const p = event.payload;
		const values = (key: string): unknown[] =>
			event.type === 'task.updated'
				? ((p.changes as Record<string, unknown[]> | undefined)?.[key] ?? [])
				: [p[key]];
		for (const v of values('assigneeId')) if (typeof v === 'string') ids.users.add(v);
		for (const v of values('categoryId')) if (typeof v === 'string') ids.categories.add(v);
		for (const v of values('statusId')) if (typeof v === 'string') ids.statuses.add(v);
	}
	const [users, categories, statuses] = await Promise.all([
		ids.users.size
			? db
					.select({ id: user.id, name: user.displayName })
					.from(user)
					.where(inArray(user.id, [...ids.users]))
			: [],
		ids.categories.size
			? db
					.select({ id: category.id, name: category.name })
					.from(category)
					.where(inArray(category.id, [...ids.categories]))
			: [],
		ids.statuses.size
			? db
					.select({ id: status.id, name: status.name })
					.from(status)
					.where(inArray(status.id, [...ids.statuses]))
			: []
	]);
	const toMap = (rows: { id: string; name: string }[]) =>
		Object.fromEntries(rows.map((r) => [r.id, r.name]));
	const userNames = toMap(users);

	return {
		...item,
		description: current.description,
		assigner: { id: current.assignerId, displayName: userNames[current.assignerId] ?? 'Unknown' },
		createdAt: current.createdAt,
		updatedAt: current.updatedAt,
		permissions: permissionsFor(actor, ref(current)),
		comments: comments.map(({ comment: c, author }) => {
			const deleted = c.deletedAt !== null;
			const check = { comment: { authorId: c.authorId }, task: ref(current) };
			return {
				id: c.id,
				author,
				body: deleted ? '' : c.body,
				createdAt: c.createdAt,
				editedAt: c.editedAt,
				deleted,
				canEdit: !deleted && can(actor, { action: 'comment:edit', ...check }),
				canDelete: !deleted && can(actor, { action: 'comment:delete', ...check })
			};
		}),
		timeline: events.map(({ event, actor: a }) => ({
			id: event.id,
			type: event.type,
			actor: a,
			payload: event.payload,
			createdAt: event.createdAt
		})),
		names: { users: userNames, categories: toMap(categories), statuses: toMap(statuses) }
	};
}

// ---------------------------------------------------------------------------------------------
// Comments
// ---------------------------------------------------------------------------------------------

export async function addComment(actor: Actor, taskId: string, body: string): Promise<string> {
	const text = parseOrThrow(commentBody, body, 'body');
	return db.transaction(async (tx) => {
		// Lock the task so a concurrent reassign or delete can't slip in after the checks.
		const current = await loadVisibleTask(tx, actor, taskId, { forUpdate: true });
		assertCan(actor, { action: 'task:comment', task: ref(current) });
		const [created] = await tx
			.insert(comment)
			.values({ taskId, authorId: actor.id, body: text })
			.returning({ id: comment.id });
		await recordEvent(tx, taskId, actor.id, 'comment.added', { commentId: created.id });
		return created.id;
	});
}

/**
 * Loads a live comment on `taskId` for editing, locking its task first (the same lock order as
 * every other task mutation, so no deadlocks) and then the comment itself. A comment on another
 * task counts as not found, so a stale or forged form can't change a task the page isn't showing.
 */
async function loadComment(tx: Tx, actor: Actor, taskId: string, commentId: string) {
	if (!isUuid(commentId)) throw new CommentNotFoundError();
	const [peek] = await tx
		.select({ taskId: comment.taskId })
		.from(comment)
		.where(eq(comment.id, commentId));
	if (!peek || peek.taskId !== taskId) throw new CommentNotFoundError();
	const parent = await loadVisibleTask(tx, actor, peek.taskId, { forUpdate: true });
	const [row] = await tx
		.select()
		.from(comment)
		.where(and(eq(comment.id, commentId), isNull(comment.deletedAt)))
		.for('update');
	if (!row) throw new CommentNotFoundError();
	return { row, check: { comment: { authorId: row.authorId }, task: ref(parent) } };
}

export async function editComment(
	actor: Actor,
	taskId: string,
	commentId: string,
	body: string
): Promise<void> {
	const text = parseOrThrow(commentBody, body, 'body');
	await db.transaction(async (tx) => {
		const { row, check } = await loadComment(tx, actor, taskId, commentId);
		assertCan(actor, { action: 'comment:edit', ...check });
		if (row.body === text) return;
		await tx
			.update(comment)
			.set({ body: text, editedAt: new Date() })
			.where(eq(comment.id, commentId));
		await recordEvent(tx, row.taskId, actor.id, 'comment.edited', { commentId });
	});
}

export async function deleteComment(
	actor: Actor,
	taskId: string,
	commentId: string
): Promise<void> {
	await db.transaction(async (tx) => {
		const { row, check } = await loadComment(tx, actor, taskId, commentId);
		assertCan(actor, { action: 'comment:delete', ...check });
		await tx.update(comment).set({ deletedAt: new Date() }).where(eq(comment.id, commentId));
		await recordEvent(tx, row.taskId, actor.id, 'comment.deleted', { commentId });
	});
}

/** Exported for the list's quick "Done" toggle (M1.6): the first `done`-kind status. */
export async function doneStatusId(): Promise<string> {
	const [row] = await db
		.select({ id: status.id })
		.from(status)
		.where(and(eq(status.kind, 'done'), eq(status.isArchived, false)))
		.orderBy(asc(status.sortOrder))
		.limit(1);
	if (!row) throw new Error('No done status configured');
	return row.id;
}

/** The status new tasks start in (and that reopened tasks return to). */
export async function defaultStatusId(): Promise<string> {
	return (await resolveDefaultStatus(db)).id;
}

/** Quick toggle from the list: mark done, or reopen to the default status. */
export async function setTaskDone(
	actor: Actor,
	taskId: string,
	expectedVersion: number,
	done: boolean
): Promise<Task> {
	const statusId = done ? await doneStatusId() : await defaultStatusId();
	return updateTask(actor, taskId, expectedVersion, { statusId });
}

export async function listStatuses() {
	return db
		.select({ id: status.id, name: status.name, kind: status.kind })
		.from(status)
		.where(eq(status.isArchived, false))
		.orderBy(asc(status.sortOrder), asc(status.name));
}
