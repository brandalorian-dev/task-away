import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import TaskFields from './TaskFields.svelte';

const options = {
	members: [
		{ id: 'jo', displayName: 'Jo' },
		{ id: 'sam', displayName: 'Sam' }
	],
	categories: [],
	statuses: []
};
const editable = { details: false, status: false, category: false, assignment: true };

describe('TaskFields assignee picker', () => {
	it('keeps an assignee missing from the options selected, so a save never reassigns (review fix)', async () => {
		await render(TaskFields, {
			mode: 'edit',
			values: { assigneeId: 'riley' },
			errors: {},
			editable,
			options
		});
		const picker = page.getByLabelText('Assigned to');
		await expect.element(picker).toHaveValue('riley');
		await expect
			.element(page.getByRole('option', { name: 'Current assignee' }))
			.toBeInTheDocument();
	});

	it('selects a listed assignee without adding the fallback', async () => {
		await render(TaskFields, {
			mode: 'edit',
			values: { assigneeId: 'sam' },
			errors: {},
			editable,
			options
		});
		await expect.element(page.getByLabelText('Assigned to')).toHaveValue('sam');
		expect(page.getByRole('option', { name: 'Current assignee' }).elements()).toHaveLength(0);
	});
});

describe('TaskFields category picker', () => {
	it('keeps a category missing from the options (archived) selected (review fix)', async () => {
		await render(TaskFields, {
			mode: 'edit',
			values: { categoryId: 'old' },
			errors: {},
			editable: { ...editable, assignment: false, category: true },
			options: { ...options, categories: [{ id: 'chores', name: 'Chores' }] }
		});
		await expect.element(page.getByLabelText('Category', { exact: true })).toHaveValue('old');
	});
});
