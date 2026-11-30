import { expect, type APIRequestContext, type Page } from '@playwright/test';

/**
 * The e2e files share one database (wiped once per run) and run in filename order on a single
 * worker: 01-* creates the household, later files build on it, 99-* runs last because it leaves
 * the parent's username locked for untrusted browsers.
 *
 * Login limits: playwright.config.ts lifts the per-address and per-device limits (all test
 * browsers share 127.0.0.1). The per-username cap of 50 attempts per 15 minutes from untrusted
 * browsers still applies, and each signIn() from a fresh browser counts toward it. The whole suite
 * uses about 15 before 99-lockout deliberately exhausts it.
 */
export const BASE_URL = 'http://localhost:4173';

/** Tests that change this password must change it back before they finish. */
export const parent = { name: 'Alex', username: 'alex', password: 'correct horse battery' };

export async function signIn(page: Page, password = parent.password) {
	await page.goto('/login');
	await page.getByLabel('Username').fill(parent.username);
	await page.getByLabel('Password or PIN').fill(password);
	await page.getByRole('button', { name: 'Sign in' }).click();
	await expect(page).not.toHaveURL(/\/login(\?|$)/);
}

export async function signOut(page: Page) {
	await page.getByLabel(/^Account menu/).click();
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
