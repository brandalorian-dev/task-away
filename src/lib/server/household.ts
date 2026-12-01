import { and, eq, isNotNull, sql } from 'drizzle-orm';
import { db } from '#lib/server/db/index.ts';
import { household, task, type Household } from '#lib/server/db/schema.ts';
import { recomputeDateOnly } from '#lib/server/due-date.ts';
import { assertCan, type Actor } from '#lib/server/policy/index.ts';
import { parseOrThrow } from '#lib/server/tasks/validation.ts';
import { householdName, timeZone as timeZoneSchema } from '#lib/shared/validation.ts';

/**
 * Once setup has completed it can never be undone, so a positive result is cached for the life of
 * the process. A negative result is re-checked on every call until setup finishes.
 */
let setupComplete = false;

export async function getHousehold(): Promise<Household | undefined> {
	const [row] = await db.select().from(household).limit(1);
	if (row) setupComplete = true;
	return row;
}

export async function isSetupComplete(): Promise<boolean> {
	if (setupComplete) return true;
	return (await getHousehold()) !== undefined;
}

export function markSetupComplete(): void {
	setupComplete = true;
}

export type HouseholdInput = { name: string; timeZone: string };

/**
 * Renames the household and changes its time zone (M1-D4). On a time zone change, every task due
 * on a date without a time is moved to 23:59 on the same date in the new zone (D16), in the same
 * transaction, so a date-only task never drifts to another day. Timed tasks keep their instant.
 * Deleted and completed tasks are included, so restoring or reopening them keeps the right date.
 * Returns how many tasks were moved.
 */
export async function updateHousehold(actor: Actor, input: HouseholdInput): Promise<number> {
	assertCan(actor, { action: 'household:manage' });
	const name = parseOrThrow(householdName, input.name, 'name');
	const timeZone = parseOrThrow(timeZoneSchema, input.timeZone, 'timeZone');

	return db.transaction(async (tx) => {
		const [current] = await tx.select().from(household).limit(1).for('update');
		if (!current) throw new Error('Household not set up');
		await tx.update(household).set({ name, timeZone, updatedAt: new Date() });
		if (current.timeZone === timeZone) return 0;

		const dateOnly = await tx
			.select({ id: task.id, dueAt: task.dueAt })
			.from(task)
			.where(and(eq(task.dueHasTime, false), isNotNull(task.dueAt)))
			.for('update');
		for (const t of dateOnly) {
			// Bump the version too, so a form opened before the change can't save a stale due date.
			await tx
				.update(task)
				.set({
					dueAt: recomputeDateOnly(t.dueAt!, current.timeZone, timeZone),
					version: sql`${task.version} + 1`
				})
				.where(eq(task.id, t.id));
		}
		return dateOnly.length;
	});
}
