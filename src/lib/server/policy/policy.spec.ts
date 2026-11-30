import { describe, expect, it } from 'vitest';
import { assertCan, can, ForbiddenError, type Actor, type TaskAction, type TaskRef } from '.';

const parent: Actor = { id: 'p1', role: 'parent' };
const otherParent: Actor = { id: 'p2', role: 'parent' };
const child: Actor = { id: 'c1', role: 'child' };
const sibling: Actor = { id: 'c2', role: 'child' };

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

describe('parents (D2)', () => {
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
			'task:view-all',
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

describe('children', () => {
	it('create tasks only for themselves (D2)', () => {
		expect(can(child, { action: 'task:create', assigneeId: child.id })).toBe(true);
		expect(can(child, { action: 'task:create', assigneeId: sibling.id })).toBe(false);
		expect(can(child, { action: 'task:create', assigneeId: parent.id })).toBe(false);
	});

	it('cannot see or touch siblings’ tasks (D12)', () => {
		expect(allowed(child, siblingsTask)).toEqual([]);
		expect(can(child, { action: 'task:view-all' })).toBe(false);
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

	it('the author or any parent can delete a comment', () => {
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
