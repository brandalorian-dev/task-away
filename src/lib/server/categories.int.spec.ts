import { beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { db } from '#lib/server/db/index.ts';
import { category } from '#lib/server/db/schema.ts';
import { ValidationError } from '#lib/server/errors.ts';
import { AUTO_COLORS, createCategory, listActiveCategories } from '#lib/server/categories.ts';
import { createUser, resetData } from '#lib/server/testing/fixtures.ts';

beforeEach(resetData);

describe('categories', () => {
	it('lets parents and children create categories (D14), cycling colors', async () => {
		const parent = await createUser('admin');
		const child = await createUser('supervised');
		const a = await createCategory(parent, { name: '  Chores ' });
		const b = await createCategory(child, { name: 'School' });
		expect(a.name).toBe('Chores');
		expect(a.color).not.toBe(b.color);
		expect((await listActiveCategories()).map((c) => c.name)).toEqual(['Chores', 'School']);
	});

	it('starts at the first automatic color (not slate) and reuses colors freed by archiving (review fix)', async () => {
		const parent = await createUser('admin');
		const first = await createCategory(parent, { name: 'A' });
		expect(first.color).toBe(AUTO_COLORS[0]);
		const second = await createCategory(parent, { name: 'B' });
		expect(second.color).toBe(AUTO_COLORS[1]);
		await db.update(category).set({ isArchived: true }).where(eq(category.id, first.id));
		// Archived categories don't use up a color; the next one fills the gap.
		expect((await createCategory(parent, { name: 'C' })).color).toBe(AUTO_COLORS[0]);
		expect((await createCategory(parent, { name: 'D' })).color).toBe(AUTO_COLORS[2]);
	});

	it('rejects blank and duplicate names (ignoring case) as field errors', async () => {
		const parent = await createUser('admin');
		await createCategory(parent, { name: 'Chores' });
		await expect(createCategory(parent, { name: 'chores' })).rejects.toThrow(ValidationError);
		await expect(createCategory(parent, { name: '   ' })).rejects.toThrow(ValidationError);
	});
});
