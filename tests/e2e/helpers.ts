import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { expect, type APIRequestContext, type BrowserContext, type Page } from '@playwright/test';

/**
 * The e2e files share one database (wiped once per run) and run in filename order on a single
 * worker: 01-* creates the household, later files build on it, 99-* runs last because it leaves
 * the parent's username locked for untrusted browsers.
 */
export const BASE_URL = 'http://localhost:4173';

/** Tests that change this password must change it back before they finish. */
export const parent = { name: 'Alex', username: 'alex', password: 'correct horse battery' };

/**
 * Like a real family member, tests sign in from one browser: the one that ran setup, which the
 * app marked as a trusted device. Without this, every fresh test browser would count against the
 * per-address login limit and the suite would lock itself out.
 */
const DEVICE_FILE = 'test-results/e2e-state/trusted-device.json';

export async function rememberTrustedDevice(context: BrowserContext) {
	const cookie = (await context.cookies()).find((c) => c.name === 'ta_device');
	expect(cookie, 'setup should mark the browser as a trusted device').toBeDefined();
	mkdirSync(dirname(DEVICE_FILE), { recursive: true });
	writeFileSync(DEVICE_FILE, JSON.stringify(cookie));
}

async function useTrustedDevice(context: BrowserContext) {
	const cookie = JSON.parse(readFileSync(DEVICE_FILE, 'utf8')) as Parameters<
		BrowserContext['addCookies']
	>[0][number];
	await context.addCookies([cookie]);
}

export async function signIn(page: Page, password = parent.password) {
	await useTrustedDevice(page.context());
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
