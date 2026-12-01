import { and, asc, count, eq, isNull, max, ne, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db, type Tx } from '#lib/server/db/index.ts';
import { CATEGORY_COLORS, category, task, type CategoryColor } from '#lib/server/db/schema.ts';
import { NotFoundError, ValidationError } from '#lib/server/errors.ts';
import { assertCan, type Actor } from '#lib/server/policy/index.ts';
import { isUuid, parseOrThrow } from '#lib/server/tasks/validation.ts';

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
 * Creates a category (parents and children, D14). Without a color, it gets the automatic color
 * used least among active categories (first in palette order on ties), so the categories people
 * see are easy to tell apart. Names are unique among active categories,
 * ignoring case; a clash is a field error on `name`. Pass `tx` to create it inside another write
 * (a task save), so it is rolled back if that write fails.
 */
/** Colors picked automatically. Slate is left out: it looks like "no category" in the list. */
export const AUTO_COLORS = CATEGORY_COLORS.filter((c) => c !== 'slate');

async function leastUsedColor(tx: Tx | typeof db): Promise<CategoryColor> {
	const active = await tx
		.select({ color: category.color })
		.from(category)
		.where(eq(category.isArchived, false));
	const uses = new Map<string, number>();
	for (const { color } of active) uses.set(color, (uses.get(color) ?? 0) + 1);
	let best: CategoryColor = AUTO_COLORS[0];
	for (const color of AUTO_COLORS) {
		if ((uses.get(color) ?? 0) < (uses.get(best) ?? 0)) best = color;
	}
	return best;
}

export async function createCategory(
	actor: Actor,
	input: { name: string; color?: CategoryColor },
	tx: Tx | typeof db = db
): Promise<CategoryOption> {
	assertCan(actor, { action: 'category:create' });
	const name = parseOrThrow(categoryName, input.name, 'name');
	const color = input.color ?? (await leastUsedColor(tx));
	const [row] = await tx
		.insert(category)
		.values({ name, color, createdBy: actor.id, sortOrder: await nextSortOrder(tx) })
		.onConflictDoNothing()
		.returning({ id: category.id, name: category.name, color: category.color });
	if (!row) throw new ValidationError({ name: 'A category with that name already exists.' });
	return row;
}

// ---------------------------------------------------------------------------------------------
// Managing categories (M1.9): Admins only (D14: others may create but not manage)
// ---------------------------------------------------------------------------------------------

export const categoryColor = z.enum(CATEGORY_COLORS, { message: 'Choose a color.' });

/** New categories go to the end of the order. */
async function nextSortOrder(tx: Tx | typeof db): Promise<number> {
	const [{ highest }] = await tx
		.select({ highest: max(category.sortOrder) })
		.from(category)
		.where(eq(category.isArchived, false));
	return (highest ?? -1) + 1;
}

export type ManagedCategory = CategoryOption & { isArchived: boolean; taskCount: number };

/** Every category with how many (not deleted) tasks use it: active in order, then archived. */
export async function listCategoriesForManagement(actor: Actor): Promise<ManagedCategory[]> {
	assertCan(actor, { action: 'category:manage' });
	return db
		.select({
			id: category.id,
			name: category.name,
			color: category.color,
			isArchived: category.isArchived,
			taskCount: count(task.id)
		})
		.from(category)
		.leftJoin(task, and(eq(task.categoryId, category.id), isNull(task.deletedAt)))
		.groupBy(category.id)
		.orderBy(asc(category.isArchived), asc(category.sortOrder), asc(category.name));
}

const DUPLICATE = 'A category with that name already exists.';

/** Postgres unique violation (the active-name index), however the driver wraps it. */
function isUniqueViolation(e: unknown): boolean {
	const code = (x: unknown) => (x as { code?: string } | null)?.code;
	return code(e) === '23505' || code((e as { cause?: unknown } | null)?.cause) === '23505';
}

/** Locks and returns a category, or throws NotFoundError. */
async function loadCategory(tx: Tx, id: string) {
	if (!isUuid(id)) throw new NotFoundError('Category not found');
	const [row] = await tx.select().from(category).where(eq(category.id, id)).for('update');
	if (!row) throw new NotFoundError('Category not found');
	return row;
}

/** An active category (other than `exceptId`) already using this name, ignoring case. */
async function nameTaken(tx: Tx, name: string, exceptId: string): Promise<boolean> {
	const [row] = await tx
		.select({ id: category.id })
		.from(category)
		.where(
			and(
				eq(category.isArchived, false),
				ne(category.id, exceptId),
				sql`lower(${category.name}) = lower(${name})`
			)
		);
	return !!row;
}

/** Runs a category write, turning a lost race on the unique name into a field error. */
async function guardUnique<T>(write: () => Promise<T>): Promise<T> {
	try {
		return await write();
	} catch (e) {
		if (isUniqueViolation(e)) throw new ValidationError({ name: DUPLICATE });
		throw e;
	}
}

/** Renames and recolors a category. Tasks keep it; history shows the new name (names resolve on read). */
export async function updateCategory(
	actor: Actor,
	id: string,
	input: { name: string; color: string }
): Promise<void> {
	assertCan(actor, { action: 'category:manage' });
	const name = parseOrThrow(categoryName, input.name, 'name');
	const color = parseOrThrow(categoryColor, input.color, 'color');
	await guardUnique(() =>
		db.transaction(async (tx) => {
			const current = await loadCategory(tx, id);
			if (!current.isArchived && (await nameTaken(tx, name, id))) {
				throw new ValidationError({ name: DUPLICATE });
			}
			await tx
				.update(category)
				.set({ name, color, updatedAt: new Date() })
				.where(eq(category.id, id));
		})
	);
}

/**
 * Archives or restores a category. Archived categories leave pickers and filters, but tasks keep
 * them. Restoring puts it at the end of the order, and fails if an active one took its name.
 */
export async function setCategoryArchived(
	actor: Actor,
	id: string,
	archived: boolean
): Promise<void> {
	assertCan(actor, { action: 'category:manage' });
	await guardUnique(() =>
		db.transaction(async (tx) => {
			const current = await loadCategory(tx, id);
			if (current.isArchived === archived) return;
			if (!archived && (await nameTaken(tx, current.name, id))) {
				throw new ValidationError({
					name: `An active category is already called “${current.name}”. Rename one of them first.`
				});
			}
			await tx
				.update(category)
				.set({
					isArchived: archived,
					...(archived ? {} : { sortOrder: await nextSortOrder(tx) }),
					updatedAt: new Date()
				})
				.where(eq(category.id, id));
		})
	);
}

/** Moves an active category one place up or down, renumbering the order so it stays tidy. */
export async function moveCategory(
	actor: Actor,
	id: string,
	direction: 'up' | 'down'
): Promise<void> {
	assertCan(actor, { action: 'category:manage' });
	await db.transaction(async (tx) => {
		const active = await tx
			.select({ id: category.id })
			.from(category)
			.where(eq(category.isArchived, false))
			.orderBy(asc(category.sortOrder), asc(category.name))
			.for('update');
		const from = active.findIndex((c) => c.id === id);
		if (from === -1) throw new NotFoundError('Category not found');
		const to = direction === 'up' ? from - 1 : from + 1;
		if (to < 0 || to >= active.length) return;
		[active[from], active[to]] = [active[to], active[from]];
		for (const [sortOrder, c] of active.entries()) {
			await tx.update(category).set({ sortOrder }).where(eq(category.id, c.id));
		}
	});
}
