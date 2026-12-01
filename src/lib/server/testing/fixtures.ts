/**
 * Integration-test helpers. Only imported from *.int.spec.ts files.
 */
import { sql } from 'drizzle-orm';
import { db } from '#lib/server/db/index.ts';
import { household, oversight, status, user, type AccessLevel } from '#lib/server/db/schema.ts';
import { loadOversees } from '#lib/server/members.ts';
import type { Actor } from '#lib/server/policy/index.ts';

/** Wipes all household data but keeps migration-seeded rows (statuses). */
export async function resetData(): Promise<void> {
	await db.execute(
		sql`truncate table task_event, comment, task, category, oversight, trusted_device, session, "user", household restart identity cascade`
	);
}

export async function createHousehold(timeZone = 'America/Chicago') {
	const [row] = await db.insert(household).values({ name: 'Test House', timeZone }).returning();
	return row;
}

const LABELS: Record<AccessLevel, string> = {
	admin: 'Admin',
	member: 'Member',
	supervised: 'Supervised'
};

let counter = 0;
export async function createUser(accessLevel: AccessLevel, name?: string) {
	counter++;
	const [row] = await db
		.insert(user)
		.values({
			username: `${accessLevel}${counter}`,
			displayName: name ?? `${LABELS[accessLevel]} ${counter}`,
			accessLevel,
			passwordHash: 'not-a-real-hash'
		})
		.returning();
	return row;
}

/** Records that `overseer` oversees each of `members` (M1-D14). */
export async function oversee(overseer: { id: string }, ...members: { id: string }[]) {
	await db
		.insert(oversight)
		.values(members.map((m) => ({ overseerId: overseer.id, memberId: m.id })));
}

/** The user as the app sees them on a request: with their oversight links loaded. */
export async function actorFor(u: { id: string; accessLevel: AccessLevel }): Promise<Actor> {
	return { id: u.id, accessLevel: u.accessLevel, oversees: await loadOversees(u.id) };
}

export async function getStatuses() {
	const rows = await db.select().from(status).orderBy(status.sortOrder);
	const byName = Object.fromEntries(rows.map((r) => [r.name, r]));
	return { rows, todo: byName['To Do'], inProgress: byName['In Progress'], done: byName['Done'] };
}
