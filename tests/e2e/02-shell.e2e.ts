import { expect, test } from '@playwright/test';
import { parent, signIn, signOut } from './helpers';

test.describe.configure({ mode: 'serial' });

test('signed-in pages share the app shell with an account menu', async ({ page }) => {
	await signIn(page);
	await expect(page.getByRole('banner').getByText('The Testers')).toBeVisible();

	const menu = page.getByLabel(`Account menu for ${parent.name}`);
	await expect(page.getByRole('link', { name: 'Change password' })).toBeHidden();
	await menu.click();
	await page.getByRole('link', { name: 'Change password' }).click();
	await expect(page).toHaveURL('/account/password');
	await page.getByRole('link', { name: 'Cancel' }).click();
	await expect(page).toHaveURL('/');

	await signOut(page);
});

test('the account menu closes on outside click and on Escape', async ({ page }) => {
	await signIn(page);
	const menu = page.getByLabel(`Account menu for ${parent.name}`);
	const changePassword = page.getByRole('link', { name: 'Change password' });

	await menu.click();
	await expect(changePassword).toBeVisible();
	await page.getByRole('heading', { name: `Hi, ${parent.name}` }).click();
	await expect(changePassword).toBeHidden();

	await menu.click();
	await expect(changePassword).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(changePassword).toBeHidden();
	await expect(menu).toBeFocused();
});

test('the skip link moves focus to the main content', async ({ page }) => {
	await signIn(page);
	await page.goto('/'); // fresh page load, so focus starts at the top of the document
	await page.keyboard.press('Tab');
	const skip = page.getByRole('link', { name: 'Skip to content' });
	await expect(skip).toBeFocused();
	await skip.press('Enter');
	await expect(page).toHaveURL(/#main$/);
});

test('the shell fits a phone screen without horizontal scrolling', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await signIn(page);
	await expect(page.getByRole('heading', { name: `Hi, ${parent.name}` })).toBeVisible();
	const overflow = await page.evaluate(
		() => document.documentElement.scrollWidth - document.documentElement.clientWidth
	);
	expect(overflow).toBe(0);
});

test('unknown pages show the friendly 404 page', async ({ page }) => {
	await signIn(page);
	const res = await page.goto('/no-such-page');
	expect(res?.status()).toBe(404);
	await expect(page.getByRole('heading', { name: 'We couldn’t find that page' })).toBeVisible();
	await page.getByRole('link', { name: 'Back to tasks' }).click();
	await expect(page).toHaveURL('/');
});
