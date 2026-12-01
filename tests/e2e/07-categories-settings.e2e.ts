import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { child, postForm, signIn, signInAs } from './helpers';
import { closeDb, HOUSEHOLD_TZ, localDate, seedTask, sql, taskByName } from './db';

test.describe.configure({ mode: 'serial' });

// One session per person for the file (sign-ins count toward the per-username limit).
let admin: BrowserContext;
let supervised: BrowserContext;

async function session(browser: Browser, signInFn: (page: Page) => Promise<void>) {
	const context = await browser.newContext();
	await signInFn(await context.newPage());
	return context;
}

async function open(context: BrowserContext, path: string) {
	const page = await context.newPage();
	await page.goto(path);
	return page;
}

test.beforeAll(async ({ browser }) => {
	admin = await session(browser, (p) => signIn(p));
	supervised = await session(browser, (p) => signInAs(p, child.username, child.pin));
});

test.afterAll(async () => {
	await Promise.all([admin?.close(), supervised?.close()]);
	await closeDb();
});

const row = (page: Page, name: string) =>
	page.getByRole('list', { name: 'Active categories' }).getByRole('listitem', { name });

test('only Admins see and use Categories and Settings', async () => {
	const page = await open(admin, '/');
	const nav = page.getByRole('navigation', { name: 'Main' }).first();
	await expect(nav.getByRole('link', { name: 'Categories' })).toBeVisible();
	await expect(nav.getByRole('link', { name: 'Settings' })).toBeVisible();

	const kid = await open(supervised, '/');
	await expect(kid.getByRole('link', { name: 'Categories' })).toHaveCount(0);
	await expect(kid.getByRole('link', { name: 'Settings' })).toHaveCount(0);
	expect((await kid.goto('/categories'))?.status()).toBe(403);
	expect((await kid.goto('/settings'))?.status()).toBe(403);
	await Promise.all([page.close(), kid.close()]);
});

test('an Admin adds, renames, recolors, and reorders categories', async () => {
	const page = await open(admin, '/categories');
	await page.getByLabel('New category name').fill('Garden tools');
	await page.getByRole('button', { name: 'Add', exact: true }).click();
	await expect(page.getByText('Added Garden tools.')).toBeVisible();
	await expect(page.getByLabel('New category name')).toHaveValue('');

	const tools = row(page, 'Garden tools');
	await tools.getByLabel('Name of Garden tools').fill('chores');
	await tools.getByRole('button', { name: 'Save' }).click();
	await expect(tools.getByRole('alert')).toHaveText('A category with that name already exists.');

	await tools.getByLabel('Name of Garden tools').fill('Tools');
	await tools.getByLabel('Color of Garden tools').selectOption('teal');
	await tools.getByRole('button', { name: 'Save' }).click();
	const renamed = row(page, 'Tools');
	await expect(renamed.getByRole('status')).toHaveText('Saved.');
	await expect(renamed.getByLabel('Color of Tools')).toHaveValue('teal');

	// New categories go last; moving up swaps with the one above.
	const names = () =>
		page
			.getByRole('list', { name: 'Active categories' })
			.getByRole('listitem')
			.evaluateAll((items) => items.map((li) => li.getAttribute('aria-label')));
	const before = await names();
	expect(before.at(-1)).toBe('Tools');
	await renamed.getByRole('button', { name: 'Move Tools up' }).click();
	await expect.poll(names).toEqual([...before.slice(0, -2), 'Tools', before.at(-2)]);
	await page.close();
});

test('archiving hides a category from pickers and filters until restored', async () => {
	const page = await open(admin, '/categories');
	await row(page, 'Tools').getByRole('button', { name: 'Archive Tools' }).click();
	const archived = page.getByRole('list', { name: 'Archived categories' });
	await expect(archived.getByRole('listitem', { name: 'Tools' })).toBeVisible();
	await expect(archived.getByRole('status')).toHaveText('Archived.');

	await page.goto('/');
	const filter = page.getByRole('list', { name: 'Category filter' });
	await expect(filter.getByRole('link', { name: 'Chores' })).toBeVisible();
	await expect(filter.getByRole('link', { name: 'Tools' })).toHaveCount(0);

	await page.goto('/categories');
	await page.getByRole('button', { name: 'Restore Tools' }).click();
	await expect(row(page, 'Tools')).toBeVisible();
	await page.close();
});

test('the add form rejects a color outside the palette (review fix)', async () => {
	const page = await open(admin, '/categories');
	const res = await postForm(page.request, '/categories?/add', { name: 'Plaid', color: 'plaid' });
	expect(res.status()).toBe(400);
	await page.reload();
	await expect(row(page, 'Plaid')).toHaveCount(0);
	await page.close();
});

test('settings keep a time zone alias the server does not list (review fix)', async () => {
	// Setup accepts the browser's zone, which may be an alias such as Asia/Kolkata.
	await sql()`update household set time_zone = 'Asia/Kolkata'`;
	const page = await open(admin, '/settings');
	try {
		await expect(page.getByLabel('Time zone')).toHaveValue('Asia/Kolkata');
	} finally {
		await sql()`update household set time_zone = ${HOUSEHOLD_TZ}`;
		await page.close();
	}
});

test('changing the time zone keeps date-only tasks on their date (D16)', async () => {
	const date = localDate(3);
	await seedTask({ name: 'Date-only chore', assignee: child.username, dueInDays: 3 });
	await sql()`delete from task where name = 'Timed chore'`;
	await sql()`
		insert into task (name, status_id, assigner_id, assignee_id, due_at, due_has_time)
		select 'Timed chore', s.id, u.id, u.id, ${`${date} 17:30`}::timestamp at time zone ${HOUSEHOLD_TZ}, true
		from status s, "user" u where s.name = 'To Do' and u.username = 'alex'`;
	const local = async (name: string, zone: string) =>
		(
			await sql()<{ local: string }[]>`
				select to_char(due_at at time zone ${zone}, 'YYYY-MM-DD HH24:MI') as local
				from task where name = ${name}`
		)[0].local;

	const page = await open(admin, '/settings');
	try {
		await page.getByLabel('Time zone').selectOption('Pacific/Auckland');
		await page.getByRole('button', { name: 'Save settings' }).click();
		await expect(page.getByRole('status')).toContainText('Settings saved.');
		await expect(page.getByRole('status')).toContainText(
			'without a due time still fall on the same date'
		);
		await expect(page.getByLabel('Time zone')).toHaveValue('Pacific/Auckland');

		expect(await local('Date-only chore', 'Pacific/Auckland')).toBe(`${date} 23:59`);
		expect(await local('Timed chore', HOUSEHOLD_TZ)).toBe(`${date} 17:30`);
		const task = await taskByName('Date-only chore');
		await page.goto(`/tasks/${task.id}`);
		await expect(page.getByLabel('Due date')).toHaveValue(date);
		await expect(page.getByLabel('Time (optional)')).toHaveValue('');
	} finally {
		// Put the household back for the files that follow.
		await page.goto('/settings');
		await page.getByLabel('Time zone').selectOption(HOUSEHOLD_TZ);
		await page.getByRole('button', { name: 'Save settings' }).click();
		await expect(page.getByRole('status')).toContainText('Settings saved.');
	}
	expect(await local('Date-only chore', HOUSEHOLD_TZ)).toBe(`${date} 23:59`);
	await sql()`delete from task where name in ('Date-only chore', 'Timed chore')`;
	await page.close();
});

test('the household can be renamed, and the name shows in the header', async () => {
	const page = await open(admin, '/settings');
	const original = await page.getByLabel('Household name').inputValue();
	await page.getByLabel('Household name').fill('The Renamed House');
	await page.getByRole('button', { name: 'Save settings' }).click();
	await expect(page.getByRole('banner')).toContainText('The Renamed House');
	await page.getByLabel('Household name').fill(original);
	await page.getByRole('button', { name: 'Save settings' }).click();
	await expect(page.getByRole('banner')).toContainText(original);
	await page.close();
});
