import { beforeEach, describe, expect, it } from 'vitest';
import { ValidationError } from '#lib/server/errors.ts';
import { createUser, resetData } from '#lib/server/testing/fixtures.ts';
import { createCategory } from '#lib/server/categories.ts';
import { readTaskForm, toNewTask, toTaskPatch } from './form.ts';

beforeEach(resetData);

function formData(entries: Record<string, string>) {
	const form = new FormData();
	for (const [k, v] of Object.entries(entries)) form.set(k, v);
	return form;
}

describe('task form', () => {
	it('reads only submitted fields, so omitted (read-only) fields are left alone', async () => {
		const parent = await createUser('parent');
		const values = readTaskForm(formData({ statusId: 'abc', categoryId: '' }));
		expect(await toTaskPatch(parent, values)).toEqual({ statusId: 'abc', categoryId: null });
	});

	it('treats an empty due date as clearing it, and keeps the time with the date', async () => {
		const parent = await createUser('parent');
		const cleared = await toTaskPatch(parent, readTaskForm(formData({ dueDate: '', dueTime: '' })));
		expect(cleared.due).toEqual({ dueDate: '', dueTime: '' });
		const timed = await toTaskPatch(
			parent,
			readTaskForm(formData({ dueDate: '2026-12-05', dueTime: '17:30' }))
		);
		expect(timed.due).toEqual({ dueDate: '2026-12-05', dueTime: '17:30' });
	});

	it('creates a new category when named, preferring it over the selected one', async () => {
		const child = await createUser('child');
		const existing = await createCategory(child, { name: 'Chores' });
		const created = await toNewTask(
			child,
			readTaskForm(formData({ name: 'x', categoryId: existing.id, newCategoryName: ' Garden ' }))
		);
		expect(created.categoryId).not.toBe(existing.id);
		expect(created.categoryId).toBeTruthy();
	});

	it('reports a duplicate new category on the newCategoryName field', async () => {
		const parent = await createUser('parent');
		await createCategory(parent, { name: 'Chores' });
		const attempt = toNewTask(
			parent,
			readTaskForm(formData({ name: 'x', newCategoryName: 'chores' }))
		);
		await expect(attempt).rejects.toThrow(ValidationError);
		await attempt.catch((e: ValidationError) =>
			expect(e.fields).toEqual({ newCategoryName: 'A category with that name already exists.' })
		);
	});
});
