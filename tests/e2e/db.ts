/**
 * Direct access to the e2e database for seeding data the UI can't create yet (task creation
 * arrives in M1.7). Dates are computed in the household time zone set up by 01-auth.
 */
import postgres from 'postgres';
import { databaseUrl } from '../../playwright.config';

export const HOUSEHOLD_TZ = 'America/Chicago';

let client: ReturnType<typeof postgres> | null = null;

/** Lazily opened connection; call closeDb() in afterAll. */
export function sql() {
	client ??= postgres(databaseUrl, { max: 1, onnotice: () => {} });
	return client;
}

export async function closeDb(): Promise<void> {
	await client?.end();
	client = null;
}

/**
 * Seeded date-only tasks are due at 23:59 household time and sorted at request time. If a run
 * starts within a few minutes of household midnight, wait until just after it so "today" can't
 * change mid-test. Returns how long it waited (ms).
 */
export async function avoidMidnight(windowMinutes = 5): Promise<number> {
	const now = Temporal.Now.zonedDateTimeISO(HOUSEHOLD_TZ);
	const untilMidnight = now.until(now.add({ days: 1 }).startOfDay()).total('milliseconds');
	if (untilMidnight > windowMinutes * 60_000) return 0;
	const wait = untilMidnight + 5_000;
	await new Promise((resolve) => setTimeout(resolve, wait));
	return wait;
}

/** YYYY-MM-DD for today + `days` in the household time zone. */
export function localDate(days = 0): string {
	return Temporal.Now.plainDateISO(HOUSEHOLD_TZ).add({ days }).toString();
}

export async function userId(username: string): Promise<string> {
	const q = sql();
	const [row] = await q<{ id: string }[]>`select id from "user" where username = ${username}`;
	if (!row) throw new Error(`No user ${username}`);
	return row.id;
}

export async function ensureChild(username: string, displayName: string): Promise<string> {
	const q = sql();
	await q`
		insert into "user" (username, display_name, access_level, credential_kind, password_hash)
		values (${username}, ${displayName}, 'supervised', 'pin', 'not-a-real-hash')
		on conflict (username) do nothing`;
	return userId(username);
}

export async function ensureCategory(name: string, color: string): Promise<string> {
	const q = sql();
	const [existing] = await q<{ id: string }[]>`select id from category where name = ${name}`;
	if (existing) return existing.id;
	const [row] = await q<{ id: string }[]>`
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

/** Seeds a task, replacing any earlier task with the same name (so reruns don't duplicate). */
export async function seedTask(t: SeedTask): Promise<string> {
	const q = sql();
	await q`delete from task where name = ${t.name}`;
	const assigneeId = await userId(t.assignee);
	const assignerId = await userId(t.creator ?? 'alex');
	const categoryId = t.category
		? (await q<{ id: string }[]>`select id from category where name = ${t.category}`)[0].id
		: null;
	const statusName = t.completedDaysAgo === undefined ? 'To Do' : 'Done';
	const [status] = await q<{ id: string }[]>`select id from status where name = ${statusName}`;
	const due = t.dueInDays === undefined ? null : `${localDate(t.dueInDays)} 23:59`;
	const [row] = await q<{ id: string }[]>`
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
	const q = sql();
	const [row] = await q<{ id: string; version: number }[]>`
		select id, version from task where name = ${name}`;
	if (!row) throw new Error(`No task ${name}`);
	return row;
}
