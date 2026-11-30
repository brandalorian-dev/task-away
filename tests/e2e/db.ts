/**
 * Direct access to the e2e database for seeding data the UI can't create yet (task creation
 * arrives in M1.7). Dates are computed in the household time zone set up by 01-auth.
 */
import postgres from 'postgres';
import { databaseUrl } from '../../playwright.config';

export const HOUSEHOLD_TZ = 'America/Chicago';

export const sql = postgres(databaseUrl, { max: 1, onnotice: () => {} });

/** YYYY-MM-DD for today + `days` in the household time zone. */
export function localDate(days = 0): string {
	return Temporal.Now.plainDateISO(HOUSEHOLD_TZ).add({ days }).toString();
}

export async function userId(username: string): Promise<string> {
	const [row] = await sql<{ id: string }[]>`select id from "user" where username = ${username}`;
	if (!row) throw new Error(`No user ${username}`);
	return row.id;
}

export async function ensureChild(username: string, displayName: string): Promise<string> {
	await sql`
		insert into "user" (username, display_name, role, credential_kind, password_hash)
		values (${username}, ${displayName}, 'child', 'pin', 'not-a-real-hash')
		on conflict (username) do nothing`;
	return userId(username);
}

export async function ensureCategory(name: string, color: string): Promise<string> {
	const [existing] = await sql<{ id: string }[]>`select id from category where name = ${name}`;
	if (existing) return existing.id;
	const [row] = await sql<{ id: string }[]>`
		insert into category (name, color) values (${name}, ${color}) returning id`;
	return row.id;
}

type SeedTask = {
	name: string;
	assignee: string;
	creator?: string;
	/** Days from today (household time); omit for no due date. Date-only (23:59 local). */
	dueInDays?: number;
	category?: string;
	/** Days ago it was completed (puts it in the Done status). */
	completedDaysAgo?: number;
};

export async function seedTask(t: SeedTask): Promise<string> {
	const assigneeId = await userId(t.assignee);
	const assignerId = await userId(t.creator ?? 'alex');
	const categoryId = t.category
		? (await sql<{ id: string }[]>`select id from category where name = ${t.category}`)[0].id
		: null;
	const statusName = t.completedDaysAgo === undefined ? 'To Do' : 'Done';
	const [status] = await sql<{ id: string }[]>`select id from status where name = ${statusName}`;
	const due = t.dueInDays === undefined ? null : `${localDate(t.dueInDays)} 23:59`;
	const [row] = await sql<{ id: string }[]>`
		insert into task (name, status_id, category_id, assigner_id, assignee_id, due_at, closed_at)
		values (
			${t.name}, ${status.id}, ${categoryId}, ${assignerId}, ${assigneeId},
			${due}::timestamp at time zone ${HOUSEHOLD_TZ},
			case when ${t.completedDaysAgo ?? null}::int is null then null
				else now() - make_interval(days => ${t.completedDaysAgo ?? 0}) end
		)
		returning id`;
	return row.id;
}

export async function taskByName(name: string) {
	const [row] = await sql<{ id: string; version: number }[]>`
		select id, version from task where name = ${name}`;
	if (!row) throw new Error(`No task ${name}`);
	return row;
}
