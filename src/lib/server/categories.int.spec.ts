import { beforeEach, describe, expect, it } from 'vitest';
import { ValidationError } from '#lib/server/errors.ts';
import { createCategory, listActiveCategories } from '#lib/server/categories.ts';
import { createUser, resetData } from '#lib/server/testing/fixtures.ts';

beforeEach(resetData);

describe('categories', () => {
	it('lets parents and children create categories (D14), cycling colors', async () => {
		const parent = await createUser('parent');
		const child = await createUser('child');
		const a = await createCategory(parent, { name: '  Chores ' });
		const b = await createCategory(child, { name: 'School' });
		expect(a.name).toBe('Chores');
		expect(a.color).not.toBe(b.color);
		expect((await listActiveCategories()).map((c) => c.name)).toEqual(['Chores', 'School']);
	});

	it('rejects blank and duplicate names (ignoring case) as field errors', async () => {
		const parent = await createUser('parent');
		await createCategory(parent, { name: 'Chores' });
		await expect(createCategory(parent, { name: 'chores' })).rejects.toThrow(ValidationError);
		await expect(createCategory(parent, { name: '   ' })).rejects.toThrow(ValidationError);
	});
});
