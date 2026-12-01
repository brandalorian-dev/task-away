import { beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { db } from '#lib/server/db/index.ts';
import { category, status, task, taskEvent, user, type User } from '#lib/server/db/schema.ts';
import {
	CommentNotFoundError,
	ConflictError,
	NotFoundError,
	ValidationError
} from '#lib/server/errors.ts';
import { ForbiddenError } from '#lib/server/policy/index.ts';
import {
	actorFor,
	createHousehold,
	createUser,
	getStatuses,
	oversee,
	resetData
} from '#lib/server/testing/fixtures.ts';
import { oversight } from '#lib/server/db/schema.ts';
import {
	addComment,
	createTask,
	deleteComment,
	deleteTask,
	editComment,
	getTask,
	listTasks,
	restoreTask,
	setTaskDone,
	updateTask,
	type TaskPatch
} from './service.ts';

let parent: User;
let otherParent: User;
let child: User;
let sibling: User;
let statuses: Awaited<ReturnType<typeof getStatuses>>;

beforeEach(async () => {
	await resetData();
	await createHousehold('America/Chicago');
	parent = await createUser('admin', 'Pat');
	otherParent = await createUser('admin', 'Quinn');
	child = await createUser('supervised', 'Sam');
	sibling = await createUser('supervised', 'Robin');
	statuses = await getStatuses();
});

async function newCategory(name = 'Chores', isArchived = false) {
	const [row] = await db.insert(category).values({ name, isArchived }).returning();
	return row;
}

async function taskByName(name: string) {
	const [row] = await db.select().from(task).where(eq(task.name, name));
	return row;
}

async function events(taskId: string) {
	return db.select().from(taskEvent).where(eq(taskEvent.taskId, taskId)).orderBy(taskEvent.id);
}

describe('createTask', () => {
	it('creates a task in the default status, recording who created it', async () => {
		const t = await createTask(parent, {
			name: '  Feed the cat ',
			assigneeId: child.id,
			due: { dueDate: '2026-12-05', dueTime: '' }
		});
		expect(t).toMatchObject({
			name: 'Feed the cat',
			statusId: statuses.todo.id,
			assignerId: parent.id,
			assigneeId: child.id,
			dueHasTime: false,
			version: 1,
			closedAt: null
		});
		expect(t.dueAt?.toISOString()).toBe('2026-12-06T05:59:00.000Z'); // 23:59 Chicago
		const [created] = await events(t.id);
		expect(created).toMatchObject({ type: 'task.created', actorId: parent.id });
		expect(created.payload).toMatchObject({ name: 'Feed the cat', assigneeId: child.id });
	});

	it('lets a child create a task only for themselves (D2)', async () => {
		const own = await createTask(child, { name: 'Practice piano' });
		expect(own).toMatchObject({ assignerId: child.id, assigneeId: child.id });
		await expect(createTask(child, { name: 'x', assigneeId: sibling.id })).rejects.toThrow(
			ForbiddenError
		);
		await expect(createTask(child, { name: 'x', assigneeId: parent.id })).rejects.toThrow(
			ForbiddenError
		);
	});

	it('rejects invalid names, inactive assignees, and archived categories', async () => {
		await expect(createTask(parent, { name: '   ' })).rejects.toThrow(ValidationError);
		await db.update(user).set({ isActive: false }).where(eq(user.id, sibling.id));
		await expect(createTask(parent, { name: 'x', assigneeId: sibling.id })).rejects.toThrow(
			ValidationError
		);
		const archived = await newCategory('Old', true);
		await expect(createTask(parent, { name: 'x', categoryId: archived.id })).rejects.toThrow(
			ValidationError
		);
	});
});

describe('updateTask: field-level permissions (§4.2, D13–D15)', () => {
	type Case = [label: string, patch: () => TaskPatch];
	const cases: Case[] = [
		['name', () => ({ name: 'Renamed' })],
		['description', () => ({ description: 'More detail' })],
		['due date', () => ({ due: { dueDate: '2026-12-24', dueTime: '18:00' } })],
		['status', () => ({ statusId: statuses.inProgress.id })],
		['category', () => ({ categoryId: chores })],
		['assignee', () => ({ assigneeId: sibling.id })]
	];
	let chores: string;
	beforeEach(async () => {
		chores = (await newCategory()).id;
	});

	// [actor, task creator, task assignee] → allowed fields
	const scenarios: [string, () => User, () => User, () => User, string[]][] = [
		[
			'parent on a task another parent assigned',
			() => otherParent,
			() => parent,
			() => child,
			['name', 'description', 'due date', 'status', 'category', 'assignee']
		],
		[
			'child on a parent-assigned task',
			() => child,
			() => parent,
			() => child,
			['status', 'category']
		],
		[
			'child on a task they created',
			() => child,
			() => child,
			() => child,
			['name', 'description', 'due date', 'status', 'category']
		]
	];

	for (const [scenario, actor, creator, assignee, allowed] of scenarios) {
		describe(scenario, () => {
			for (const [label, patch] of cases) {
				const expectAllowed = allowed.includes(label);
				it(`${expectAllowed ? 'may' : 'may not'} change the ${label}`, async () => {
					const t = await createTask(creator(), { name: 'Task', assigneeId: assignee().id });
					const attempt = updateTask(actor(), t.id, t.version, patch());
					if (expectAllowed) {
						const updated = await attempt;
						expect(updated.version).toBe(2);
					} else {
						await expect(attempt).rejects.toThrow(ForbiddenError);
						const [unchanged] = await db.select().from(task).where(eq(task.id, t.id));
						expect(unchanged.version).toBe(1);
					}
				});
			}
		});
	}

	it('hides siblings’ tasks entirely from children (D12)', async () => {
		const t = await createTask(parent, { name: 'Sibling’s', assigneeId: sibling.id });
		await expect(updateTask(child, t.id, 1, { statusId: statuses.done.id })).rejects.toThrow(
			NotFoundError
		);
		await expect(getTask(child, t.id)).rejects.toThrow(NotFoundError);
		await expect(addComment(child, t.id, 'hi')).rejects.toThrow(NotFoundError);
		await expect(deleteTask(child, t.id)).rejects.toThrow(NotFoundError);
	});

	it('ignores resubmitted unchanged values for fields the actor cannot edit', async () => {
		const t = await createTask(parent, {
			name: 'Dishes',
			assigneeId: child.id,
			due: { dueDate: '2026-12-05', dueTime: '18:00' }
		});
		const updated = await updateTask(child, t.id, 1, {
			name: 'Dishes',
			due: { dueDate: '2026-12-05', dueTime: '18:00' },
			assigneeId: child.id,
			statusId: statuses.inProgress.id
		});
		expect(updated.statusId).toBe(statuses.inProgress.id);
	});

	it('does nothing (no new version or event) when nothing changes', async () => {
		const t = await createTask(parent, { name: 'Same' });
		const result = await updateTask(parent, t.id, 1, { name: 'Same' });
		expect(result.version).toBe(1);
		expect(await events(t.id)).toHaveLength(1);
	});
});

describe('updateTask: versions, closing, history', () => {
	it('rejects a stale version (M1-D3)', async () => {
		const t = await createTask(parent, { name: 'Shared' });
		await updateTask(parent, t.id, 1, { name: 'First edit' });
		await expect(updateTask(otherParent, t.id, 1, { name: 'Second edit' })).rejects.toThrow(
			ConflictError
		);
	});

	it('sets closedAt when moving into a done status and clears it when moving out', async () => {
		const t = await createTask(parent, { name: 'Close me', assigneeId: child.id });
		const done = await updateTask(child, t.id, 1, { statusId: statuses.done.id });
		expect(done.closedAt).toBeInstanceOf(Date);
		const stillDone = await updateTask(parent, t.id, 2, { name: 'Close me!' });
		expect(stillDone.closedAt).toEqual(done.closedAt);
		const reopened = await updateTask(child, t.id, 3, { statusId: statuses.todo.id });
		expect(reopened.closedAt).toBeNull();
	});

	it('records only the fields that changed, with old and new values', async () => {
		const t = await createTask(parent, { name: 'Old', description: 'Same' });
		await updateTask(parent, t.id, 1, {
			name: 'New',
			description: 'Same',
			due: { dueDate: '2026-12-05', dueTime: '' }
		});
		const [, updated] = await events(t.id);
		expect(updated.type).toBe('task.updated');
		expect(updated.payload).toEqual({
			changes: {
				name: ['Old', 'New'],
				dueAt: [null, '2026-12-06T05:59:00.000Z']
			},
			// The zone date-only values were written in, so history keeps their date (M1.9).
			timeZone: 'America/Chicago'
		});
	});

	it('validates the new status, category, and assignee', async () => {
		const t = await createTask(parent, { name: 'x' });
		const archived = await newCategory('Old', true);
		await expect(updateTask(parent, t.id, 1, { categoryId: archived.id })).rejects.toThrow(
			ValidationError
		);
		await expect(
			updateTask(parent, t.id, 1, { statusId: '00000000-0000-4000-8000-000000000000' })
		).rejects.toThrow(ValidationError);
	});
});

describe('new categories created with a task (review fix)', () => {
	async function categoryNames() {
		return (await db.select({ name: category.name }).from(category)).map((c) => c.name);
	}

	it('creates the category with the task, preferring it over the picked one', async () => {
		const chores = await newCategory();
		const t = await createTask(child, {
			name: 'Weed beds',
			categoryId: chores.id,
			newCategoryName: ' Garden '
		});
		const [garden] = await db.select().from(category).where(eq(category.name, 'Garden'));
		expect(t.categoryId).toBe(garden.id);
	});

	it('leaves no category behind when the task save fails', async () => {
		await expect(createTask(parent, { name: '', newCategoryName: 'Garden' })).rejects.toThrow(
			ValidationError
		);
		const t = await createTask(parent, { name: 'x' });
		await expect(
			updateTask(parent, t.id, t.version + 1, { newCategoryName: 'Garden' })
		).rejects.toThrow(ConflictError);
		await expect(
			updateTask(parent, t.id, t.version, { name: '', newCategoryName: 'Garden' })
		).rejects.toThrow(ValidationError);
		expect(await categoryNames()).toEqual([]);
		// So the retry works.
		const saved = await updateTask(parent, t.id, t.version, { newCategoryName: 'Garden' });
		expect(saved.categoryId).toBeTruthy();
	});

	it('does not create a category for someone who may not change the category', async () => {
		const t = await createTask(parent, { name: 'x', assigneeId: child.id });
		await expect(
			updateTask(sibling, t.id, t.version, { newCategoryName: 'Garden' })
		).rejects.toThrow(NotFoundError);
		expect(await categoryNames()).toEqual([]);
	});

	it('reports a duplicate name on the newCategoryName field', async () => {
		await newCategory('Chores');
		const attempt = createTask(parent, { name: 'x', newCategoryName: 'chores' });
		await expect(attempt).rejects.toMatchObject({
			fields: { newCategoryName: 'A category with that name already exists.' }
		});
	});
});

describe('delete and restore (M1-D2)', () => {
	it('lets parents soft-delete and restore; deleted tasks vanish from reads', async () => {
		const t = await createTask(parent, { name: 'Oops', assigneeId: child.id });
		await deleteTask(otherParent, t.id);
		await expect(getTask(parent, t.id)).rejects.toThrow(NotFoundError);
		expect((await listTasks(parent)).open).toHaveLength(0);

		await restoreTask(parent, t.id);
		expect((await listTasks(parent)).open.map((i) => i.id)).toEqual([t.id]);
		expect((await events(t.id)).map((e) => e.type)).toEqual([
			'task.created',
			'task.deleted',
			'task.restored'
		]);
	});

	it('does not let children delete or restore, even their own tasks', async () => {
		const own = await createTask(child, { name: 'Mine' });
		await expect(deleteTask(child, own.id)).rejects.toThrow(ForbiddenError);
		await deleteTask(parent, own.id);
		await expect(restoreTask(child, own.id)).rejects.toThrow(ForbiddenError);
	});
});

describe('listTasks', () => {
	const now = new Date('2026-11-30T18:00:00Z'); // Mon Nov 30, noon in Chicago

	it('gives children only their own tasks, whatever filters they send (D12)', async () => {
		await createTask(parent, { name: 'Sam’s', assigneeId: child.id });
		await createTask(parent, { name: 'Robin’s', assigneeId: sibling.id });
		expect((await listTasks(child, {}, now)).open.map((t) => t.name)).toEqual(['Sam’s']);
		// Filtering by someone outside their scope finds nothing rather than widening it.
		expect((await listTasks(child, { assigneeId: sibling.id }, now)).open).toEqual([]);
	});

	it('filters by assignee and category for parents, ordering by due date with no-date last', async () => {
		const chores = await newCategory();
		await createTask(parent, { name: 'No date', assigneeId: child.id });
		await createTask(parent, {
			name: 'Later',
			assigneeId: child.id,
			categoryId: chores.id,
			due: { dueDate: '2026-12-10', dueTime: '' }
		});
		await createTask(parent, {
			name: 'Sooner',
			assigneeId: child.id,
			due: { dueDate: '2026-12-01', dueTime: '' }
		});
		await createTask(parent, { name: 'Robin’s', assigneeId: sibling.id });

		const forChild = await listTasks(parent, { assigneeId: child.id }, now);
		expect(forChild.open.map((t) => t.name)).toEqual(['Sooner', 'Later', 'No date']);
		const chore = await listTasks(parent, { categoryId: chores.id }, now);
		expect(chore.open.map((t) => [t.name, t.category?.name])).toEqual([['Later', 'Chores']]);
	});

	it('keeps tasks completed today visible; older ones only with completed: all (M1-D12)', async () => {
		const today = await createTask(parent, { name: 'Done today' });
		const older = await createTask(parent, { name: 'Done last week' });
		await db
			.update(task)
			.set({ statusId: statuses.done.id, closedAt: new Date('2026-11-30T15:00:00Z') })
			.where(eq(task.id, today.id));
		await db
			.update(task)
			.set({ statusId: statuses.done.id, closedAt: new Date('2026-11-23T15:00:00Z') })
			.where(eq(task.id, older.id));

		expect((await listTasks(parent, {}, now)).completed.map((t) => t.name)).toEqual(['Done today']);
		const all = await listTasks(parent, { completed: 'all', completedLimit: 1 }, now);
		expect(all.completed.map((t) => t.name)).toEqual(['Done today']);
		expect(all.hasMoreCompleted).toBe(true);
	});

	it('tells the list which tasks the viewer can tick off', async () => {
		await createTask(parent, { name: 'Sam’s', assigneeId: child.id });
		const [item] = (await listTasks(child, {}, now)).open;
		expect(item.permissions.editStatus).toBe(true);
	});
});

describe('getTask', () => {
	it('returns permissions, comments, and a timeline with resolved names', async () => {
		const chores = await newCategory();
		const t = await createTask(parent, { name: 'Rake leaves', assigneeId: child.id });
		await updateTask(parent, t.id, 1, { categoryId: chores.id, assigneeId: sibling.id });

		const detail = await getTask(parent, t.id);
		expect(detail.assigner.displayName).toBe('Pat');
		expect(detail.permissions).toEqual({
			editDetails: true,
			editStatus: true,
			editCategory: true,
			editAssignment: true,
			comment: true,
			delete: true
		});
		expect(detail.timeline.map((e) => [e.type, e.actor.displayName])).toEqual([
			['task.created', 'Pat'],
			['task.updated', 'Pat']
		]);
		expect(detail.names.users[sibling.id]).toBe('Robin');
		expect(detail.names.users[child.id]).toBe('Sam');
		expect(detail.names.categories[chores.id]).toBe('Chores');
		expect(detail.names.statuses[statuses.todo.id]).toBe('To Do');
	});

	it('gives children the permissions the matrix allows', async () => {
		const t = await createTask(parent, { name: 'Assigned', assigneeId: child.id });
		expect((await getTask(child, t.id)).permissions).toEqual({
			editDetails: false,
			editStatus: true,
			editCategory: true,
			editAssignment: false,
			comment: true,
			delete: false
		});
	});
});

describe('comments (M1-D9)', () => {
	it('lets the assignee and parents comment; authors edit; authors or parents delete', async () => {
		const t = await createTask(parent, { name: 'Homework', assigneeId: child.id });
		const mine = await addComment(child, t.id, '  Started it  ');
		const theirs = await addComment(parent, t.id, 'Great!');

		await editComment(child, t.id, mine, 'Halfway done');
		await expect(editComment(parent, t.id, mine, 'Parents cannot edit this')).rejects.toThrow(
			ForbiddenError
		);
		await expect(deleteComment(child, t.id, theirs)).rejects.toThrow(ForbiddenError);
		await deleteComment(otherParent, t.id, mine);

		const detail = await getTask(child, t.id);
		expect(detail.comments.map((c) => [c.author.displayName, c.body, c.deleted])).toEqual([
			['Sam', '', true],
			['Pat', 'Great!', false]
		]);
		expect(detail.comments[1]).toMatchObject({ canEdit: false, canDelete: false });
		expect(detail.timeline.map((e) => e.type)).toEqual([
			'task.created',
			'comment.added',
			'comment.added',
			'comment.edited',
			'comment.deleted'
		]);
	});

	it('rejects empty comments and edits to deleted comments', async () => {
		const t = await createTask(parent, { name: 'x' });
		await expect(addComment(parent, t.id, '   ')).rejects.toThrow(ValidationError);
		const c = await addComment(parent, t.id, 'Hi');
		await deleteComment(parent, t.id, c);
		await expect(editComment(parent, t.id, c, 'Back again')).rejects.toThrow(CommentNotFoundError);
		await expect(deleteComment(parent, t.id, c)).rejects.toThrow(CommentNotFoundError);
	});

	it('only changes a comment through the task it belongs to (review fix)', async () => {
		const t1 = await createTask(parent, { name: 'One' });
		const t2 = await createTask(parent, { name: 'Two' });
		const c = await addComment(parent, t2.id, 'On task two');
		await expect(editComment(parent, t1.id, c, 'Moved?')).rejects.toThrow(CommentNotFoundError);
		await expect(deleteComment(parent, t1.id, c)).rejects.toThrow(CommentNotFoundError);
		const detail = await getTask(parent, t2.id);
		expect(detail.comments.map((x) => [x.body, x.deleted])).toEqual([['On task two', false]]);
	});
});

describe('malformed input never reaches the database (review fixes)', () => {
	const notAUuid = 'abc';

	it('treats malformed task and comment IDs as not found', async () => {
		await expect(getTask(parent, notAUuid)).rejects.toThrow(NotFoundError);
		await expect(updateTask(parent, notAUuid, 1, { name: 'x' })).rejects.toThrow(NotFoundError);
		await expect(deleteTask(parent, notAUuid)).rejects.toThrow(NotFoundError);
		await expect(addComment(parent, notAUuid, 'hi')).rejects.toThrow(NotFoundError);
		await expect(editComment(parent, notAUuid, notAUuid, 'hi')).rejects.toThrow(NotFoundError);
		await expect(deleteComment(parent, '', '')).rejects.toThrow(NotFoundError);
	});

	it('rejects empty or malformed status and assignee IDs as field errors', async () => {
		const t = await createTask(parent, { name: 'x' });
		for (const patch of [
			{ statusId: '' },
			{ statusId: notAUuid },
			{ assigneeId: '' },
			{ assigneeId: notAUuid },
			{ categoryId: notAUuid }
		]) {
			await expect(updateTask(parent, t.id, 1, patch)).rejects.toThrow(ValidationError);
		}
		const [unchanged] = await db.select().from(task).where(eq(task.id, t.id));
		expect(unchanged.version).toBe(1);
	});

	it('treats an empty category as "no category" and an empty assignee as yourself', async () => {
		const chores = await newCategory();
		const t = await createTask(parent, { name: 'x', assigneeId: '', categoryId: '' });
		expect(t).toMatchObject({ assigneeId: parent.id, categoryId: null });
		const withCategory = await updateTask(parent, t.id, 1, { categoryId: chores.id });
		const cleared = await updateTask(parent, t.id, withCategory.version, { categoryId: '' });
		expect(cleared.categoryId).toBeNull();
	});

	it('reports impossible due dates as field errors', async () => {
		const feb30 = { dueDate: '2026-02-30', dueTime: '' };
		await expect(createTask(parent, { name: 'x', due: feb30 })).rejects.toThrow(ValidationError);
		const t = await createTask(parent, { name: 'x' });
		await expect(updateTask(parent, t.id, 1, { due: feb30 })).rejects.toThrow(ValidationError);
		await expect(
			updateTask(parent, t.id, 1, { due: { dueDate: '', dueTime: '09:00' } })
		).rejects.toThrow(ValidationError);
	});

	it('returns nothing for a malformed list filter instead of failing or ignoring it', async () => {
		await createTask(parent, { name: 'x' });
		const list = await listTasks(parent, { categoryId: notAUuid, assigneeId: notAUuid });
		expect(list.open).toHaveLength(0);
	});
});

describe('Members and oversight (M1-D14)', () => {
	const now = new Date('2026-11-30T18:00:00Z');

	it('see and manage tasks of people they oversee, and only those', async () => {
		const jo = await createUser('member', 'Jo');
		await oversee(jo, child);
		const actor = await actorFor(jo);
		await createTask(parent, { name: 'Sam’s', assigneeId: child.id });
		await createTask(parent, { name: 'Robin’s', assigneeId: sibling.id });
		await createTask(parent, { name: 'Pat’s', assigneeId: parent.id });
		const mine = await createTask(actor, { name: 'Jo’s' });
		const forSam = await createTask(actor, { name: 'From Jo', assigneeId: child.id });

		const names = (await listTasks(actor, {}, now)).open.map((t) => t.name).sort();
		expect(names).toEqual(['From Jo', 'Jo’s', 'Sam’s']);
		const robins = await taskByName('Robin’s');
		await expect(getTask(actor, robins.id)).rejects.toThrow(NotFoundError);
		await expect(createTask(actor, { name: 'x', assigneeId: sibling.id })).rejects.toThrow(
			ForbiddenError
		);

		// Full control within scope: edit, reassign between Jo and Sam, delete.
		const edited = await updateTask(actor, forSam.id, forSam.version, {
			name: 'From Jo (edited)',
			assigneeId: jo.id
		});
		expect(edited.assigneeId).toBe(jo.id);
		await expect(
			updateTask(actor, mine.id, mine.version, { assigneeId: sibling.id })
		).rejects.toThrow(ForbiddenError);
		await deleteTask(actor, mine.id);
	});

	it('without links, a Member is independent: own tasks only', async () => {
		const casey = await actorFor(await createUser('member', 'Casey'));
		await createTask(parent, { name: 'Sam’s', assigneeId: child.id });
		const own = await createTask(parent, { name: 'Casey’s', assigneeId: casey.id });
		expect((await listTasks(casey, {}, now)).open.map((t) => t.name)).toEqual(['Casey’s']);
		// Full control over their own task, even one an Admin assigned.
		await updateTask(casey, own.id, own.version, { name: 'Casey’s (renamed)' });
		await deleteTask(casey, own.id);
	});

	it('lets overseers delete others’ comments on overseen tasks only', async () => {
		const jo = await createUser('member', 'Jo');
		await oversee(jo, child);
		const actor = await actorFor(jo);
		const samTask = await createTask(parent, { name: 'Sam’s', assigneeId: child.id });
		const joTask = await createTask(parent, { name: 'Jo’s', assigneeId: jo.id });
		const onSam = await addComment(child, samTask.id, 'Done!');
		const onJo = await addComment(parent, joTask.id, 'Please hurry');
		await deleteComment(actor, samTask.id, onSam);
		await expect(deleteComment(actor, joTask.id, onJo)).rejects.toThrow(ForbiddenError);
	});

	it('loses access as soon as the link is removed, without moving tasks', async () => {
		const jo = await createUser('member', 'Jo');
		await oversee(jo, child);
		const t = await createTask(parent, { name: 'Sam’s', assigneeId: child.id });
		expect((await getTask(await actorFor(jo), t.id)).name).toBe('Sam’s');
		await db.delete(oversight).where(eq(oversight.overseerId, jo.id));
		await expect(getTask(await actorFor(jo), t.id)).rejects.toThrow(NotFoundError);
		expect((await getTask(parent, t.id)).assignee.id).toBe(child.id);
	});
});

describe('completed-task paging', () => {
	it('never repeats or skips tasks completed at the same instant', async () => {
		const closedAt = new Date('2026-11-30T15:00:00Z');
		const ids: string[] = [];
		for (let i = 0; i < 4; i++) {
			const t = await createTask(parent, { name: `Done ${i}` });
			await db.update(task).set({ statusId: statuses.done.id, closedAt }).where(eq(task.id, t.id));
			ids.push(t.id);
		}
		const seen: string[] = [];
		for (let offset = 0; offset < 4; offset++) {
			const page = await listTasks(parent, {
				completed: 'all',
				completedLimit: 1,
				completedOffset: offset
			});
			seen.push(...page.completed.map((t) => t.id));
		}
		expect([...seen].sort()).toEqual([...ids].sort());
	});
});

describe('setTaskDone (list toggle)', () => {
	it('marks done and reopens to the default status', async () => {
		const t = await createTask(parent, { name: 'Toggle me', assigneeId: child.id });
		const done = await setTaskDone(child, t.id, 1, true);
		expect(done).toMatchObject({ statusId: statuses.done.id });
		const reopened = await setTaskDone(child, t.id, done.version, false);
		expect(reopened).toMatchObject({ statusId: statuses.todo.id, closedAt: null });
	});

	it('reopens to the first open status if the default was archived', async () => {
		const t = await createTask(parent, { name: 'Toggle me' });
		const done = await setTaskDone(parent, t.id, 1, true);
		const [backlog] = await db
			.insert(status)
			.values({ name: 'Backlog', kind: 'open', sortOrder: 5 })
			.returning();
		await db.update(status).set({ isArchived: true }).where(eq(status.id, statuses.todo.id));
		try {
			const reopened = await setTaskDone(parent, t.id, done.version, false);
			expect(reopened.statusId).toBe(backlog.id);
		} finally {
			await db.update(status).set({ isArchived: false }).where(eq(status.id, statuses.todo.id));
			await db.delete(task).where(eq(task.id, t.id));
			await db.delete(status).where(eq(status.id, backlog.id));
		}
	});
});

describe('archived default status (review fix)', () => {
	it('starts new tasks in the first open status when the default is archived', async () => {
		const [backlog] = await db
			.insert(status)
			.values({ name: 'Backlog', kind: 'open', sortOrder: 5 })
			.returning();
		await db.update(status).set({ isArchived: true }).where(eq(status.id, statuses.todo.id));
		try {
			const t = await createTask(parent, { name: 'New' });
			expect(t.statusId).toBe(backlog.id);
			await db.delete(task).where(eq(task.id, t.id));
		} finally {
			await db.update(status).set({ isArchived: false }).where(eq(status.id, statuses.todo.id));
			await db.delete(status).where(eq(status.id, backlog.id));
		}
	});
});

describe('status filter (review fix)', () => {
	it('narrows open tasks but keeps tasks completed today visible', async () => {
		const open = await createTask(parent, { name: 'Open' });
		const busy = await createTask(parent, { name: 'Busy' });
		await updateTask(parent, busy.id, 1, { statusId: statuses.inProgress.id });
		const done = await createTask(parent, { name: 'Done' });
		await setTaskDone(parent, done.id, 1, true);

		const todo = await listTasks(parent, { statusId: statuses.todo.id });
		expect(todo.open.map((t) => t.id)).toEqual([open.id]);
		expect(todo.completed.map((t) => t.id)).toEqual([done.id]);
	});

	it('with a done status, shows only completed tasks in that status', async () => {
		await createTask(parent, { name: 'Open' });
		const done = await createTask(parent, { name: 'Done' });
		await setTaskDone(parent, done.id, 1, true);
		const list = await listTasks(parent, { statusId: statuses.done.id, completed: 'all' });
		expect(list.open).toEqual([]);
		expect(list.completed.map((t) => t.id)).toEqual([done.id]);
	});
});
