import { asc, count, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db, type Tx } from '#lib/server/db/index.ts';
import { CATEGORY_COLORS, category, type CategoryColor } from '#lib/server/db/schema.ts';
import { ValidationError } from '#lib/server/errors.ts';
import { assertCan, type Actor } from '#lib/server/policy/index.ts';
import { parseOrThrow } from '#lib/server/tasks/validation.ts';

export const categoryName = z
	.string()
	.trim()
	.min(1, 'Give the category a name.')
	.max(40, 'At most 40 characters.');

export type CategoryOption = { id: string; name: string; color: string };

/** Active categories, for pickers and filters. */
export async function listActiveCategories(): Promise<CategoryOption[]> {
	return db
		.select({ id: category.id, name: category.name, color: category.color })
		.from(category)
		.where(eq(category.isArchived, false))
		.orderBy(asc(category.sortOrder), asc(category.name));
}

/**
 * Creates a category (parents and children, D14). Without a color, the next palette color is
 * used so categories are easy to tell apart. Names are unique among active categories,
 * ignoring case; a clash is a field error on `name`. Pass `tx` to create it inside another write
 * (a task save), so it is rolled back if that write fails.
 */
export async function createCategory(
	actor: Actor,
	input: { name: string; color?: CategoryColor },
	tx: Tx | typeof db = db
): Promise<CategoryOption> {
	assertCan(actor, { action: 'category:create' });
	const name = parseOrThrow(categoryName, input.name, 'name');
	const [{ total }] = await tx.select({ total: count() }).from(category);
	const color = input.color ?? CATEGORY_COLORS[(total + 1) % CATEGORY_COLORS.length];
	const [row] = await tx
		.insert(category)
		.values({ name, color, createdBy: actor.id })
		.onConflictDoNothing()
		.returning({ id: category.id, name: category.name, color: category.color });
	if (!row) throw new ValidationError({ name: 'A category with that name already exists.' });
	return row;
}
