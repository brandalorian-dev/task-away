import { expect, test } from '@playwright/test';
import { signIn } from './helpers';
import { closeDb, ensureChild, HOUSEHOLD_TZ, sql } from './db';

/**
 * M1 plan §7.4: with 1,000 tasks across 5 members, the task list must render on the server in
 * under 150 ms on a developer machine (a proxy for staying well under a second on a Raspberry
 * Pi 4). Shared CI runners are slower and noisier, so CI gets a looser budget; the time is
 * printed either way.
 */
const BUDGET_MS = Number(process.env.PERF_BUDGET_MS ?? (process.env.CI ? 600 : 150));
const PREFIX = 'Perf task';

test.afterAll(async () => {
	await sql()`delete from task where name like ${`${PREFIX}%`}`;
	await closeDb();
});

test('the task list renders 1,000 tasks quickly', async ({ page }) => {
	await ensureChild('casey', 'Casey');
	// 1,000 tasks spread over 5 people, the categories, and due dates from 10 days ago to a month
	// out (a fifth with no date, a tenth completed today).
	await sql()`
		with people as (
			select id, row_number() over (order by username) - 1 as n
			from "user" where username in ('alex', 'jordan', 'robin', 'sam', 'casey')
		), cats as (
			select id, row_number() over (order by name) - 1 as n
			from category where not is_archived
		)
		insert into task (name, status_id, category_id, assigner_id, assignee_id, due_at, closed_at)
		select
			${PREFIX} || ' ' || g,
			(select id from status where name = case when g % 10 = 0 then 'Done' else 'To Do' end),
			(select id from cats where n = g % greatest((select count(*) from cats), 1)),
			(select id from people where n = 0),
			(select id from people where n = g % 5),
			case when g % 5 = 0 then null
				else (current_date + (g % 40 - 10) * interval '1 day' + time '23:59')
					at time zone ${HOUSEHOLD_TZ} end,
			case when g % 10 = 0 then now() else null end
		from generate_series(1, 1000) as g`;
	const [{ total }] = await sql()<{ total: number }[]>`
		select count(*)::int as total from task where name like ${`${PREFIX}%`}`;
	expect(total).toBe(1000);

	await signIn(page);
	await page.request.get('/'); // warm up (route code, query plans)
	const times: number[] = [];
	for (let i = 0; i < 7; i++) {
		const start = performance.now();
		const res = await page.request.get('/');
		await res.body();
		expect(res.ok()).toBe(true);
		times.push(performance.now() - start);
	}
	const median = times.sort((a, b) => a - b)[Math.floor(times.length / 2)];
	console.log(
		`Task list with 1,000 tasks: median ${median.toFixed(1)} ms (budget ${BUDGET_MS} ms)`
	);
	expect(median).toBeLessThan(BUDGET_MS);
});
