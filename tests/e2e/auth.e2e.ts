import { execFileSync } from 'node:child_process';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { databaseUrl } from '../../playwright.config';

test.describe.configure({ mode: 'serial' });

const parent = { name: 'Alex', username: 'alex', password: 'correct horse battery' };

test('health check reports ok', async ({ request }) => {
	const res = await request.get('/healthz');
	expect(res.ok()).toBe(true);
	expect(await res.json()).toEqual({ status: 'ok' });
});

test('a fresh install redirects to setup and creates the household', async ({ browser }) => {
	// Kolkata has two IANA names (Asia/Kolkata, Asia/Calcutta) that browsers and Node disagree on;
	// whichever the browser reports must be preselected, not the server's zone or the first entry.
	const context = await browser.newContext({ timezoneId: 'Asia/Kolkata' });
	const page = await context.newPage();
	await page.goto('/');
	await expect(page).toHaveURL(/\/setup$/);
	const browserZone = await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone);
	expect(['Asia/Kolkata', 'Asia/Calcutta']).toContain(browserZone);
	await expect(page.getByLabel('Time zone')).toHaveValue(browserZone);

	await page.getByLabel('Household name').fill('The Testers');
	await page.getByLabel('Time zone').selectOption('America/Chicago');
	await page.getByLabel('Display name').fill(parent.name);
	await page.getByLabel('Username').fill(parent.username);
	await page.getByLabel('Password', { exact: true }).fill(parent.password);
	await page.getByLabel('Confirm password').fill('mismatch');
	await page.getByRole('button', { name: 'Create household' }).click();
	await expect(page.getByText('Passwords do not match.')).toBeVisible();

	await page.getByLabel('Password', { exact: true }).fill(parent.password);
	await page.getByLabel('Confirm password').fill(parent.password);
	await page.getByRole('button', { name: 'Create household' }).click();

	await expect(page).toHaveURL('/');
	await expect(page.getByRole('heading', { name: `Hi, ${parent.name}` })).toBeVisible();
	await expect(page.getByText('The Testers', { exact: true })).toBeVisible();
	await context.close();
});

test('setup cannot be run twice', async ({ page }) => {
	await page.goto('/setup');
	await expect(page).toHaveURL(/\/login$/);
});

test('signed-out users are sent to login, and can sign back in', async ({ page }) => {
	await page.goto('/');
	await expect(page).toHaveURL(/\/login$/);

	await page.getByLabel('Username').fill(parent.username);
	await page.getByLabel('Password or PIN').fill('wrong password');
	await page.getByRole('button', { name: 'Sign in' }).click();
	await expect(page.getByRole('alert')).toHaveText('Incorrect username or password.');

	await page.getByLabel('Password or PIN').fill(parent.password);
	await page.getByRole('button', { name: 'Sign in' }).click();
	await expect(page.getByRole('heading', { name: `Hi, ${parent.name}` })).toBeVisible();

	await page.getByRole('button', { name: 'Sign out' }).click();
	await expect(page).toHaveURL(/\/login$/);
	await page.goto('/');
	await expect(page).toHaveURL(/\/login$/);
});

test('the login form keeps the username after repeated failures', async ({ page }) => {
	await page.goto('/login');
	await page.getByLabel('Username').fill(parent.username);
	for (let i = 0; i < 2; i++) {
		await page.getByLabel('Password or PIN').fill(`wrong ${i}`);
		await page.getByRole('button', { name: 'Sign in' }).click();
		await expect(page.getByRole('alert')).toBeVisible();
		await expect(page.getByLabel('Username')).toHaveValue(parent.username);
		await expect(page.getByLabel('Password or PIN')).toHaveValue('');
	}
});

test('sign-in keeps the original query string and rejects off-site redirects', async ({ page }) => {
	await page.goto('/?view=mine');
	await expect(page).toHaveURL('/login?redirectTo=%2F%3Fview%3Dmine');

	await page.goto('/login?redirectTo=/%5Cevil.example');
	await page.getByLabel('Username').fill(parent.username);
	await page.getByLabel('Password or PIN').fill(parent.password);
	await page.getByRole('button', { name: 'Sign in' }).click();
	await expect(page).toHaveURL('/');
});

test('after an admin reset the user must choose a new password', async ({ page }) => {
	const output = execFileSync('node', ['cli/task-away.ts', 'reset-password', parent.username], {
		env: { ...process.env, DATABASE_URL: databaseUrl },
		encoding: 'utf8'
	});
	const temporary = /Temporary password for \S+: (\S+)/.exec(output)?.[1];
	expect(temporary).toBeTruthy();

	await page.goto('/login');
	await page.getByLabel('Username').fill(parent.username);
	await page.getByLabel('Password or PIN').fill(temporary!);
	await page.getByRole('button', { name: 'Sign in' }).click();
	await expect(page).toHaveURL('/account/password');

	// Every other page redirects back until the password is changed.
	await page.goto('/');
	await expect(page).toHaveURL('/account/password');

	parent.password = 'a brand new password';
	await page.getByLabel('Current password').fill(temporary!);
	await page.getByLabel('New password', { exact: true }).fill(parent.password);
	await page.getByLabel('Confirm new password').fill(parent.password);
	await page.getByRole('button', { name: 'Change password' }).click();
	await expect(page.getByRole('status')).toHaveText(
		'Password changed. Other devices have been signed out.'
	);
	await expect(page.getByRole('heading', { name: `Hi, ${parent.name}` })).toBeVisible();
});

async function signIn(page: Page, password = parent.password) {
	await page.goto('/login');
	await page.getByLabel('Username').fill(parent.username);
	await page.getByLabel('Password or PIN').fill(password);
	await page.getByRole('button', { name: 'Sign in' }).click();
}

/** Posts a form the way a browser without JavaScript would. */
function postForm(request: APIRequestContext, path: string, form: Record<string, string>) {
	return request.post(path, {
		form,
		headers: { origin: 'http://localhost:4173', accept: 'text/html' },
		maxRedirects: 0
	});
}

test('signing in again replaces the previous session', async ({ browser, page }) => {
	await signIn(page);
	await expect(page.getByRole('heading', { name: `Hi, ${parent.name}` })).toBeVisible();
	const before = (await page.context().cookies()).find((c) => c.name === 'ta_session');
	expect(before).toBeDefined();

	const res = await postForm(page.request, '/login', {
		username: parent.username,
		password: parent.password
	});
	expect(res.status()).toBe(303);

	const stale = await browser.newContext();
	await stale.addCookies([before!]);
	const stalePage = await stale.newPage();
	await stalePage.goto('/');
	await expect(stalePage).toHaveURL(/\/login$/);
	await stale.close();
});

test('the change-password form limits current-password guesses', async ({ page }) => {
	await signIn(page);
	await expect(page.getByRole('heading', { name: `Hi, ${parent.name}` })).toBeVisible();
	const statuses: number[] = [];
	for (let i = 0; i < 11; i++) {
		const res = await postForm(page.request, '/account/password', {
			currentPassword: `guess ${i}`,
			newPassword: 'whatever new password',
			confirmPassword: 'whatever new password'
		});
		statuses.push(res.status());
	}
	expect(statuses.slice(0, 10).every((s) => s === 400)).toBe(true);
	expect(statuses[10]).toBe(429);
});

// Keep last: it locks the username for untrusted devices for the rest of the run.
test('a trusted device can sign in while others have locked the username', async ({
	browser,
	playwright
}) => {
	const trusted = await browser.newContext();
	const trustedPage = await trusted.newPage();
	await signIn(trustedPage);
	await expect(trustedPage.getByRole('heading', { name: `Hi, ${parent.name}` })).toBeVisible();
	await trustedPage.getByRole('button', { name: 'Sign out' }).click();

	const attacker = await playwright.request.newContext({ baseURL: 'http://localhost:4173' });
	for (let i = 0; i < 50; i++) {
		await postForm(attacker, '/login', { username: parent.username, password: `guess ${i}` });
	}
	const blocked = await postForm(attacker, '/login', {
		username: parent.username,
		password: parent.password
	});
	expect(blocked.status()).toBe(429);
	await attacker.dispose();

	await signIn(trustedPage);
	await expect(trustedPage.getByRole('heading', { name: `Hi, ${parent.name}` })).toBeVisible();
	await trusted.close();
});
