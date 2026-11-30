import { describe, expect, it } from 'vitest';
import { readTaskForm, toNewTask, toTaskPatch } from './form.ts';

function formData(entries: Record<string, string>) {
	const form = new FormData();
	for (const [k, v] of Object.entries(entries)) form.set(k, v);
	return form;
}

describe('task form', () => {
	it('reads only submitted fields, so omitted (read-only) fields are left alone', () => {
		const values = readTaskForm(formData({ statusId: 'abc', categoryId: '' }));
		expect(toTaskPatch(values)).toEqual({ statusId: 'abc', categoryId: null });
	});

	it('treats an empty due date as clearing it, and keeps the time with the date', () => {
		const cleared = toTaskPatch(readTaskForm(formData({ dueDate: '', dueTime: '' })));
		expect(cleared.due).toEqual({ dueDate: '', dueTime: '' });
		const timed = toTaskPatch(readTaskForm(formData({ dueDate: '2026-12-05', dueTime: '17:30' })));
		expect(timed.due).toEqual({ dueDate: '2026-12-05', dueTime: '17:30' });
	});

	it('passes a new category name through for the service to create, without writing anything', () => {
		const values = readTaskForm(
			formData({ name: 'x', categoryId: 'c1', newCategoryName: 'Garden' })
		);
		expect(toNewTask(values)).toMatchObject({ categoryId: 'c1', newCategoryName: 'Garden' });
		expect(toTaskPatch(values)).toMatchObject({ categoryId: 'c1', newCategoryName: 'Garden' });
		expect(toTaskPatch(readTaskForm(formData({ newCategoryName: '  ' })))).toEqual({});
	});
});
