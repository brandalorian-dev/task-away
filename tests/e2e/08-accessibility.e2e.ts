import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { accountMenu, child, signIn, signInAs } from './helpers';
import { closeDb, taskByName, userId } from './db';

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

async function visit(context: BrowserContext, path: string, label = path) {
	const page = await context.newPage();
	await page.goto(path);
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
	await page.setViewportSize(VIEWPORTS[0]);
	await accountMenu(page).click();
	await check(page, 'account menu');
	await page.close();
});

test('Supervised pages', async () => {
	const task = await taskByName('Math homework');
	for (const path of ['/', '/tasks/new', `/tasks/${task.id}`]) {
		await visit(supervised, path, `${path} (Supervised)`);
	}
});

test('error pages', async () => {
	await visit(admin, '/tasks/00000000-0000-4000-8000-000000000000', 'not found');
	await visit(supervised, '/members', 'forbidden');
});

test('forms work without JavaScript: new task, categories, settings', async ({ browser }) => {
	const context = await browser.newContext({
		javaScriptEnabled: false,
		storageState: await admin.storageState()
	});
	const page = await context.newPage();

	await page.goto('/tasks/new');
	await page.getByLabel('Name').fill('Water the lawn');
	await page.getByRole('button', { name: 'Add task' }).click();
	await expect(page.getByRole('status')).toHaveText('Task added.');

	await page.goto('/categories');
	const chores = page
		.getByRole('list', { name: 'Active categories' })
		.getByRole('listitem', { name: 'Chores' });
	await chores.getByLabel('Name of Chores').fill('Chores!');
	await chores.getByRole('button', { name: 'Save' }).click();
	const renamed = page
		.getByRole('list', { name: 'Active categories' })
		.getByRole('listitem', { name: 'Chores!' });
	await expect(renamed.getByRole('status')).toHaveText('Saved.');
	await renamed.getByLabel('Name of Chores!').fill('Chores');
	await renamed.getByRole('button', { name: 'Save' }).click();
	await expect(page.getByRole('listitem', { name: 'Chores', exact: true })).toBeVisible();

	await page.goto('/settings');
	await page.getByRole('button', { name: 'Save settings' }).click();
	await expect(page.getByRole('status')).toHaveText('Settings saved.');
	await context.close();
});
