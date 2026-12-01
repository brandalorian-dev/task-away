import { expect, type APIRequestContext, type Page } from '@playwright/test';

/**
 * The e2e files share one database (wiped once per run) and run in filename order on a single
 * worker: 01-* creates the household, later files build on it, 99-* runs last because it leaves
 * the parent's username locked for untrusted browsers.
 *
 * Login limits: playwright.config.ts lifts the per-address and per-device limits (all test
 * browsers share 127.0.0.1). The per-username cap of 50 attempts per 15 minutes from untrusted
 * browsers still applies, and each signIn() from a fresh browser counts toward it (success
 * doesn't reset it). The suite uses about 35 before 99-lockout deliberately exhausts it, so new
 * files should sign in once and reuse the session (see 06-comments-history.e2e.ts).
 */
export const BASE_URL = 'http://localhost:4173';

/** The Admin created at setup. Tests that change this password must change it back. */
export const parent = { name: 'Alex', username: 'alex', password: 'correct horse battery' };

/** A Supervised account added by 03-members.e2e.ts; later files can sign in as it. */
export const child = { name: 'Sam', username: 'sam', pin: '246810' };

export async function signIn(page: Page, password = parent.password) {
	await signInAs(page, parent.username, password);
}

export async function signInAs(page: Page, username: string, password: string) {
	await page.goto('/login');
	await page.getByLabel('Username').fill(username);
	await page.getByLabel('Password or PIN').fill(password);
	await page.getByRole('button', { name: 'Sign in' }).click();
	await expect(page).not.toHaveURL(/\/login(\?|$)/);
}

/** The account menu's toggle (a <summary> whose accessible name starts "Account menu for"). */
export function accountMenu(page: Page, name?: string) {
	return page.locator('summary', {
		hasText: name ? `Account menu for ${name}` : 'Account menu for'
	});
}

export async function signOut(page: Page) {
	await accountMenu(page).click();
	await page.getByRole('button', { name: 'Sign out' }).click();
	await expect(page).toHaveURL(/\/login$/);
}

export async function changePassword(page: Page, current: string, next: string) {
	await page.getByLabel('Current password').fill(current);
	await page.getByLabel('New password', { exact: true }).fill(next);
	await page.getByLabel('Confirm new password').fill(next);
	await page.getByRole('button', { name: 'Change password' }).click();
}

/** Posts a form the way a browser without JavaScript would. */
export function postForm(request: APIRequestContext, path: string, form: Record<string, string>) {
	return request.post(path, {
		form,
		headers: { origin: BASE_URL, accept: 'text/html' },
		maxRedirects: 0
	});
}
