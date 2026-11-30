/**
 * Integration-test helpers. Only imported from *.int.spec.ts files.
 */
import { sql } from 'drizzle-orm';
import { db } from '#lib/server/db/index.ts';
import { household, status, user, type UserRole } from '#lib/server/db/schema.ts';

/** Wipes all household data but keeps migration-seeded rows (statuses). */
export async function resetData(): Promise<void> {
	await db.execute(
		sql`truncate table task_event, comment, task, category, trusted_device, session, "user", household restart identity cascade`
	);
}

export async function createHousehold(timeZone = 'America/Chicago') {
	const [row] = await db.insert(household).values({ name: 'Test House', timeZone }).returning();
	return row;
}

let counter = 0;
export async function createUser(role: UserRole, name?: string) {
	counter++;
	const [row] = await db
		.insert(user)
		.values({
			username: `${role}${counter}`,
			displayName: name ?? `${role === 'parent' ? 'Parent' : 'Child'} ${counter}`,
			role,
			passwordHash: 'not-a-real-hash'
		})
		.returning();
	return row;
}

export async function getStatuses() {
	const rows = await db.select().from(status).orderBy(status.sortOrder);
	const byName = Object.fromEntries(rows.map((r) => [r.name, r]));
	return { rows, todo: byName['To Do'], inProgress: byName['In Progress'], done: byName['Done'] };
}
