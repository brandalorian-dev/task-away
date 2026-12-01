import { and, eq, isNotNull, sql } from 'drizzle-orm';
import { db } from '#lib/server/db/index.ts';
import { household, task, taskEvent, type Household } from '#lib/server/db/schema.ts';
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

/** Rows per statement when moving due dates; well under Postgres's parameter limit. */
const BATCH = 1000;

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
		// Dates are worked out by the due-date module (the one place for time zone math), then
		// written in batches. Each task gets a new version (so a form opened before the change
		// can't save a stale due date), a fresh updated time, and a history entry saying why.
		const moved = dateOnly.map((t) => ({
			id: t.id,
			from: t.dueAt!,
			to: recomputeDateOnly(t.dueAt!, current.timeZone, timeZone)
		}));
		for (let i = 0; i < moved.length; i += BATCH) {
			const batch = moved.slice(i, i + BATCH);
			const rows = sql.join(
				batch.map((m) => sql`(${m.id}::uuid, ${m.to.toISOString()}::timestamptz)`),
				sql`, `
			);
			await tx.execute(sql`
				update ${task} set
					due_at = v.due_at,
					version = ${task.version} + 1,
					updated_at = now()
				from (values ${rows}) as v(id, due_at)
				where ${task.id} = v.id`);
			await tx.insert(taskEvent).values(
				batch.map((m) => ({
					taskId: m.id,
					actorId: actor.id,
					type: 'task.updated' as const,
					payload: {
						changes: { dueAt: [m.from.toISOString(), m.to.toISOString()] },
						timeZoneChange: { from: current.timeZone, to: timeZone }
					}
				}))
			);
		}
		return dateOnly.length;
	});
}
