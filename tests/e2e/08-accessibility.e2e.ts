import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { accountMenu, child, signIn, signInAs } from './helpers';
import { closeDb, sql, taskByName, userId } from './db';

/**
 * M1.10: every page passes an axe scan with no serious or critical violations, and fits a phone
 * (390 px) without sideways scrolling as well as a desktop. One session per person for the file,
 * because sign-ins count toward the per-username limit (see helpers.ts).
 */
test.describe.configure({ mode: 'serial' });

const VIEWPORTS = [
	{ name: 'desktop', width: 1280, height: 800 },
	{ name: 'phone', width: 390, height: 844 }
] as const;

let admin: BrowserContext;
let supervised: BrowserContext;

async function session(browser: Browser, signInFn: (page: Page) => Promise<void>) {
	const context = await browser.newContext();
	await signInFn(await context.newPage());
	return context;
}

test.beforeAll(async ({ browser }) => {
	admin = await session(browser, (p) => signIn(p));
	supervised = await session(browser, (p) => signInAs(p, child.username, child.pin));
});

test.afterAll(async () => {
	await Promise.all([admin?.close(), supervised?.close()]);
	await closeDb();
});

/** Serious and critical axe violations, summarised so a failure says what and where. */
async function seriousViolations(page: Page) {
	const results = await new AxeBuilder({ page }).analyze();
	return results.violations
		.filter((v) => v.impact === 'serious' || v.impact === 'critical')
		.map((v) => ({
			rule: v.id,
			help: v.help,
			targets: v.nodes.slice(0, 3).map((n) => n.target.join(' '))
		}));
}

async function check(page: Page, label: string) {
	for (const viewport of VIEWPORTS) {
		await page.setViewportSize(viewport);
		const where = `${label} (${viewport.name})`;
		expect.soft(await seriousViolations(page), `axe: ${where}`).toEqual([]);
		const overflow = await page.evaluate(
			() => document.documentElement.scrollWidth - document.documentElement.clientWidth
		);
		expect.soft(overflow, `sideways scrolling: ${where}`).toBe(0);
	}
}

/**
 * Opens a page and scans it, after checking it is the page we meant: the expected status, no
 * redirect (an expired session would land on /login and scan that instead), and a main heading.
 */
async function visit(
	context: BrowserContext,
	path: string,
	{ label = path, status = 200 }: { label?: string; status?: number } = {}
) {
	const page = await context.newPage();
	const res = await page.goto(path);
	expect(res?.status(), `status: ${label}`).toBe(status);
	expect(new URL(page.url()).pathname, `no redirect: ${label}`).toBe(
		new URL(path, 'http://x').pathname
	);
	await expect(page.getByRole('heading', { level: 1 }).first(), `heading: ${label}`).toBeVisible();
	await page.waitForLoadState('networkidle');
	await check(page, label);
	await page.close();
}

test('the sign-in page', async ({ page }) => {
	await page.goto('/login');
	await check(page, '/login');
});

test('Admin pages', async () => {
	const task = await taskByName('Math homework');
	for (const path of [
		'/',
		'/?completed=all',
		'/tasks/new',
		`/tasks/${task.id}`,
		'/members',
		`/members/${await userId(child.username)}`,
		'/categories',
		'/settings',
		'/account/password'
	]) {
		await visit(admin, path);
	}
});

test('the task drawer and the account menu', async () => {
	const page = await admin.newPage();
	await page.goto('/');
	await page.getByRole('link', { name: 'Math homework' }).click();
	await expect(page.getByRole('dialog', { name: 'Math homework' })).toBeVisible();
	await check(page, 'task drawer');
	await page.keyboard.press('Escape');
	await expect(page.getByRole('dialog')).toBeHidden();
	await page.setViewportSize(VIEWPORTS[0]);
	await accountMenu(page).click();
	await check(page, 'account menu');
	await page.close();
});

test('Supervised pages', async () => {
	const task = await taskByName('Math homework');
	for (const path of ['/', '/tasks/new', `/tasks/${task.id}`]) {
		await visit(supervised, path, { label: `${path} (Supervised)` });
	}
});

test('error pages', async () => {
	await visit(admin, '/tasks/00000000-0000-4000-8000-000000000000', {
		label: 'not found',
		status: 404
	});
	await visit(supervised, '/members', { label: 'forbidden', status: 403 });
});

test('forms work without JavaScript: new task, categories, settings', async ({ browser }) => {
	const context = await browser.newContext({
		javaScriptEnabled: false,
		storageState: await admin.storageState()
	});
	const page = await context.newPage();
	const list = page.getByRole('list', { name: 'Active categories' });
	try {
		await page.goto('/tasks/new');
		await page.getByLabel('Name').fill('Water the lawn');
		await page.getByRole('button', { name: 'Add task' }).click();
		await expect(page.getByRole('status')).toHaveText('Task added.');

		await page.goto('/categories');
		const chores = list.getByRole('listitem', { name: 'Chores' });
		await chores.getByLabel('Name of Chores').fill('Chores!');
		await chores.getByRole('button', { name: 'Save' }).click();
		await expect(list.getByRole('listitem', { name: 'Chores!' }).getByRole('status')).toHaveText(
			'Saved.'
		);

		await page.goto('/settings');
		await page.getByRole('button', { name: 'Save settings' }).click();
		await expect(page.getByRole('status')).toHaveText('Settings saved.');
	} finally {
		// Leave the shared data as later files expect it, even if a step above failed.
		await sql()`delete from task where name = 'Water the lawn'`;
		await sql()`update category set name = 'Chores' where name = 'Chores!'`;
		await context.close();
	}
});
