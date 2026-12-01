import { beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { db } from '#lib/server/db/index.ts';
import { category } from '#lib/server/db/schema.ts';
import { NotFoundError, ValidationError } from '#lib/server/errors.ts';
import { ForbiddenError } from '#lib/server/policy/index.ts';
import {
	AUTO_COLORS,
	createCategory,
	listActiveCategories,
	listCategoriesForManagement,
	moveCategory,
	setCategoryArchived,
	updateCategory
} from '#lib/server/categories.ts';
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

describe('managing categories (M1.9)', () => {
	it('is for Admins only', async () => {
		const admin = await createUser('admin');
		const c = await createCategory(admin, { name: 'Chores' });
		for (const level of ['member', 'supervised'] as const) {
			const actor = await createUser(level);
			await expect(listCategoriesForManagement(actor)).rejects.toThrow(ForbiddenError);
			await expect(updateCategory(actor, c.id, { name: 'X', color: 'red' })).rejects.toThrow(
				ForbiddenError
			);
			await expect(setCategoryArchived(actor, c.id, true)).rejects.toThrow(ForbiddenError);
			await expect(moveCategory(actor, c.id, 'up')).rejects.toThrow(ForbiddenError);
		}
	});

	it('renames and recolors, rejecting a name another active category uses', async () => {
		const admin = await createUser('admin');
		const chores = await createCategory(admin, { name: 'Chores' });
		await createCategory(admin, { name: 'School' });
		await updateCategory(admin, chores.id, { name: 'House jobs', color: 'pink' });
		expect(await listActiveCategories()).toContainEqual({
			id: chores.id,
			name: 'House jobs',
			color: 'pink'
		});
		await expect(
			updateCategory(admin, chores.id, { name: 'school', color: 'pink' })
		).rejects.toMatchObject({ fields: { name: 'A category with that name already exists.' } });
		await expect(
			updateCategory(admin, chores.id, { name: 'Fine', color: 'plaid' })
		).rejects.toThrow(ValidationError);
		await expect(updateCategory(admin, 'not-a-uuid', { name: 'x', color: 'red' })).rejects.toThrow(
			NotFoundError
		);
	});

	it('archives (leaving pickers, keeping task counts) and restores at the end', async () => {
		const admin = await createUser('admin');
		const a = await createCategory(admin, { name: 'A' });
		await createCategory(admin, { name: 'B' });
		await setCategoryArchived(admin, a.id, true);
		expect((await listActiveCategories()).map((c) => c.name)).toEqual(['B']);
		const managed = await listCategoriesForManagement(admin);
		expect(managed.map((c) => [c.name, c.isArchived, c.taskCount])).toEqual([
			['B', false, 0],
			['A', true, 0]
		]);

		// Its name is free while archived; restoring then needs a rename first.
		const again = await createCategory(admin, { name: 'a' });
		await expect(setCategoryArchived(admin, a.id, false)).rejects.toThrow(ValidationError);
		await setCategoryArchived(admin, again.id, true);
		await setCategoryArchived(admin, a.id, false);
		expect((await listActiveCategories()).map((c) => c.name)).toEqual(['B', 'A']);
	});

	it('moves categories up and down, and new ones go last', async () => {
		const admin = await createUser('admin');
		const [a, , c] = [
			await createCategory(admin, { name: 'Zebra' }),
			await createCategory(admin, { name: 'Apple' }),
			await createCategory(admin, { name: 'Mango' })
		];
		const names = async () => (await listActiveCategories()).map((x) => x.name);
		expect(await names()).toEqual(['Zebra', 'Apple', 'Mango']);
		await moveCategory(admin, c.id, 'up');
		expect(await names()).toEqual(['Zebra', 'Mango', 'Apple']);
		await moveCategory(admin, a.id, 'up'); // already first: no change
		await moveCategory(admin, a.id, 'down');
		expect(await names()).toEqual(['Mango', 'Zebra', 'Apple']);
		await createCategory(admin, { name: 'Banana' });
		expect(await names()).toEqual(['Mango', 'Zebra', 'Apple', 'Banana']);
	});
});
