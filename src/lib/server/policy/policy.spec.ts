import { describe, expect, it } from 'vitest';
import {
	assertCan,
	can,
	ForbiddenError,
	taskScope,
	type Actor,
	type TaskAction,
	type TaskRef
} from '.';

// The original parent/child cases now describe Admins and Supervised accounts (M1-D14).
const parent: Actor = { id: 'p1', accessLevel: 'admin' };
const otherParent: Actor = { id: 'p2', accessLevel: 'admin' };
const child: Actor = { id: 'c1', accessLevel: 'supervised' };
const sibling: Actor = { id: 'c2', accessLevel: 'supervised' };

const assignedByParent: TaskRef = { assignerId: parent.id, assigneeId: child.id };
const selfCreated: TaskRef = { assignerId: child.id, assigneeId: child.id };
const siblingsTask: TaskRef = { assignerId: parent.id, assigneeId: sibling.id };

const taskActions: TaskAction[] = [
	'task:view',
	'task:edit-details',
	'task:edit-status',
	'task:edit-category',
	'task:edit-assignment',
	'task:comment',
	'task:delete',
	'task:request-change',
	'task:review-change-request',
	'task:verify'
];

function allowed(actor: Actor, task: TaskRef): TaskAction[] {
	return taskActions.filter((action) => can(actor, { action, task }));
}

describe('Admins (D2)', () => {
	it('can do everything on any task except file change requests', () => {
		for (const task of [assignedByParent, selfCreated, siblingsTask]) {
			expect(allowed(otherParent, task)).toEqual(
				taskActions.filter((a) => a !== 'task:request-change')
			);
		}
	});

	it('can create tasks for anyone and manage the household', () => {
		expect(can(parent, { action: 'task:create', assigneeId: child.id })).toBe(true);
		expect(can(parent, { action: 'task:create', assigneeId: otherParent.id })).toBe(true);
		for (const action of [
			'task:view-others',
			'category:create',
			'category:manage',
			'user:manage',
			'status:manage',
			'household:manage'
		] as const) {
			expect(can(parent, { action })).toBe(true);
		}
	});
});

describe('Supervised accounts (D12–D15)', () => {
	it('create tasks only for themselves (D2)', () => {
		expect(can(child, { action: 'task:create', assigneeId: child.id })).toBe(true);
		expect(can(child, { action: 'task:create', assigneeId: sibling.id })).toBe(false);
		expect(can(child, { action: 'task:create', assigneeId: parent.id })).toBe(false);
	});

	it('cannot see or touch siblings’ tasks (D12)', () => {
		expect(allowed(child, siblingsTask)).toEqual([]);
		expect(can(child, { action: 'task:view-others' })).toBe(false);
	});

	it('on parent-assigned tasks: status, category, comments, and change requests only (D13–D15)', () => {
		expect(allowed(child, assignedByParent)).toEqual([
			'task:view',
			'task:edit-status',
			'task:edit-category',
			'task:comment',
			'task:request-change'
		]);
	});

	it('on self-created tasks: may edit details directly (D13)', () => {
		expect(allowed(child, selfCreated)).toEqual([
			'task:view',
			'task:edit-details',
			'task:edit-status',
			'task:edit-category',
			'task:comment'
		]);
	});

	it('may create categories but not manage them (D14)', () => {
		expect(can(child, { action: 'category:create' })).toBe(true);
		expect(can(child, { action: 'category:manage' })).toBe(false);
	});

	it('cannot manage users, statuses, or settings', () => {
		for (const action of ['user:manage', 'status:manage', 'household:manage'] as const) {
			expect(can(child, { action })).toBe(false);
		}
	});
});

describe('assertCan', () => {
	it('throws ForbiddenError when denied', () => {
		expect(() => assertCan(child, { action: 'task:delete', task: selfCreated })).toThrow(
			ForbiddenError
		);
		expect(() => assertCan(parent, { action: 'task:delete', task: selfCreated })).not.toThrow();
	});
});

describe('comments (M1-D9)', () => {
	const byChild = { authorId: child.id };
	const byParent = { authorId: parent.id };

	it('only the author can edit a comment, parents included', () => {
		expect(can(child, { action: 'comment:edit', comment: byChild, task: assignedByParent })).toBe(
			true
		);
		expect(can(parent, { action: 'comment:edit', comment: byChild, task: assignedByParent })).toBe(
			false
		);
		expect(can(parent, { action: 'comment:edit', comment: byParent, task: assignedByParent })).toBe(
			true
		);
	});

	it('the author or any Admin can delete a comment', () => {
		expect(can(child, { action: 'comment:delete', comment: byChild, task: assignedByParent })).toBe(
			true
		);
		expect(
			can(otherParent, { action: 'comment:delete', comment: byChild, task: assignedByParent })
		).toBe(true);
		expect(
			can(child, { action: 'comment:delete', comment: byParent, task: assignedByParent })
		).toBe(false);
	});

	it('an Admin can delete others’ comments on their own task too (review fix)', () => {
		const ownTask: TaskRef = { assignerId: parent.id, assigneeId: parent.id };
		expect(can(parent, { action: 'comment:delete', comment: byChild, task: ownTask })).toBe(true);
	});

	it('nobody can act on comments of a task they cannot see (D12)', () => {
		const onSiblingsTask = { authorId: child.id };
		expect(
			can(child, { action: 'comment:edit', comment: onSiblingsTask, task: siblingsTask })
		).toBe(false);
		expect(
			can(child, { action: 'comment:delete', comment: onSiblingsTask, task: siblingsTask })
		).toBe(false);
	});
});

describe('Members (M1-D14)', () => {
	// Jo oversees the child; Casey is a Member who oversees nobody (a roommate).
	const jo: Actor = { id: 'm1', accessLevel: 'member', oversees: new Set([child.id]) };
	const casey: Actor = { id: 'm2', accessLevel: 'member', oversees: new Set() };
	const joOwn: TaskRef = { assignerId: parent.id, assigneeId: jo.id };
	const caseyOwn: TaskRef = { assignerId: casey.id, assigneeId: casey.id };
	const fullControl = taskActions.filter(
		(a) => !['task:request-change', 'task:review-change-request', 'task:verify'].includes(a)
	);

	it('fully manage tasks of people they oversee, including verifying them', () => {
		expect(allowed(jo, assignedByParent)).toEqual(
			taskActions.filter((a) => a !== 'task:request-change')
		);
	});

	it('fully manage their own tasks, but cannot verify or review their own work', () => {
		expect(allowed(jo, joOwn)).toEqual(fullControl);
		expect(allowed(casey, caseyOwn)).toEqual(fullControl);
	});

	it('cannot see tasks of anyone outside their scope', () => {
		expect(allowed(jo, siblingsTask)).toEqual([]);
		expect(allowed(casey, assignedByParent)).toEqual([]);
		expect(allowed(jo, caseyOwn)).toEqual([]);
	});

	it('create and reassign tasks only within their scope', () => {
		for (const action of ['task:create', 'task:assign-to'] as const) {
			expect(can(jo, { action, assigneeId: jo.id })).toBe(true);
			expect(can(jo, { action, assigneeId: child.id })).toBe(true);
			expect(can(jo, { action, assigneeId: sibling.id })).toBe(false);
			expect(can(jo, { action, assigneeId: parent.id })).toBe(false);
			expect(can(casey, { action, assigneeId: jo.id })).toBe(false);
		}
	});

	it('see other people only when they oversee someone', () => {
		expect(can(jo, { action: 'task:view-others' })).toBe(true);
		expect(can(casey, { action: 'task:view-others' })).toBe(false);
	});

	it('create categories but cannot manage the household', () => {
		expect(can(jo, { action: 'category:create' })).toBe(true);
		for (const action of [
			'category:manage',
			'user:manage',
			'status:manage',
			'household:manage'
		] as const) {
			expect(can(jo, { action })).toBe(false);
		}
	});

	it('delete others’ comments only on tasks of people they oversee', () => {
		const byParent = { authorId: parent.id };
		expect(can(jo, { action: 'comment:delete', comment: byParent, task: assignedByParent })).toBe(
			true
		);
		expect(can(jo, { action: 'comment:delete', comment: byParent, task: joOwn })).toBe(false);
		expect(can(jo, { action: 'comment:delete', comment: { authorId: jo.id }, task: joOwn })).toBe(
			true
		);
	});

	it('links on non-Members grant nothing', () => {
		const odd: Actor = { id: 'c3', accessLevel: 'supervised', oversees: new Set([sibling.id]) };
		expect(allowed(odd, siblingsTask)).toEqual([]);
		expect(can(odd, { action: 'task:create', assigneeId: sibling.id })).toBe(false);
	});
});

describe('taskScope', () => {
	it('is everyone for Admins, self plus overseen for Members, self otherwise', () => {
		expect(taskScope(parent)).toEqual({ all: true });
		expect(taskScope({ id: 'm1', accessLevel: 'member', oversees: new Set(['c1', 'm1']) })).toEqual(
			{ all: false, userIds: ['m1', 'c1'] }
		);
		expect(taskScope({ id: 'c1', accessLevel: 'supervised', oversees: new Set(['c2']) })).toEqual({
			all: false,
			userIds: ['c1']
		});
		// An actor built without links can never see more than their own tasks.
		expect(taskScope({ id: 'm9', accessLevel: 'member' })).toEqual({ all: false, userIds: ['m9'] });
	});
});
