import { expect, test } from '@playwright/test';
import { child, parent, postForm, signIn, signInAs, signOut } from './helpers';

test.describe.configure({ mode: 'serial' });

test('a parent adds a child with a PIN, and the child can sign in', async ({ page }) => {
	await signIn(page);
	await page
		.getByRole('navigation', { name: 'Main' })
		.first()
		.getByRole('link', { name: 'Family' })
		.click();
	await expect(page).toHaveURL('/family');
	await expect(page.getByRole('list', { name: 'Family members' })).toContainText(parent.name);

	await page.getByText('Add a family member').click();
	await page.getByLabel('Display name').fill(child.name);
	await page.getByLabel('Username').fill(child.username);
	await page.getByRole('radio', { name: 'Child' }).check();
	await page.getByRole('radio', { name: 'PIN' }).check();
	await page.locator('input[name="secret"]').fill('12345'); // too short
	await page.getByLabel('Confirm pin').fill('12345');
	await page.getByRole('button', { name: 'Add member' }).click();
	await expect(page.getByText('PINs are 6–12 digits.')).toBeVisible();

	await page.locator('input[name="secret"]').fill(child.pin);
	await page.getByLabel('Confirm pin').fill(child.pin);
	await page.getByRole('button', { name: 'Add member' }).click();
	await expect(page.getByRole('status')).toHaveText(`Added ${child.name}. They can sign in now.`);
	await expect(page.getByRole('list', { name: 'Family members' })).toContainText(
		`@${child.username} · signs in with a PIN`
	);

	// Usernames are unique. The form reopens with the defaults (child, PIN) selected again.
	await page.getByText('Add a family member').click();
	await expect(page.getByRole('radio', { name: 'Child' })).toBeChecked();
	await expect(page.getByRole('radio', { name: 'PIN' })).toBeChecked();
	await page.getByLabel('Display name').fill('Copycat');
	await page.getByLabel('Username').fill(child.username);
	await page.locator('input[name="secret"]').fill('654321');
	await page.getByLabel('Confirm pin').fill('654321');
	await page.getByRole('button', { name: 'Add member' }).click();
	await expect(page.getByText('That username is already taken.')).toBeVisible();
	await signOut(page);

	await signInAs(page, child.username, child.pin);
	await expect(page.getByRole('heading', { name: 'My tasks' })).toBeVisible();
	await expect(page.getByText(`Hi, ${child.name}!`)).toBeVisible();
});

test('switching back to Child after a failed parent submit restores the PIN default', async ({
	page
}) => {
	await signIn(page);
	await page.goto('/family');
	await page.getByText('Add a family member').click();
	await page.getByLabel('Display name').fill('Jordan');
	await page.getByLabel('Username').fill('jordan');
	await page.getByRole('radio', { name: 'Parent' }).check();
	await page.locator('input[name="secret"]').fill('short');
	await page.getByLabel('Confirm password').fill('short');
	await page.getByRole('button', { name: 'Add member' }).click();
	await expect(page.getByText('At least 8 characters.', { exact: true })).toBeVisible();

	await page.getByRole('radio', { name: 'Child' }).check();
	await expect(page.getByRole('radio', { name: 'PIN' })).toBeChecked();
	await signOut(page);
});

test('children cannot see or use the Family page', async ({ page }) => {
	await signInAs(page, child.username, child.pin);
	await expect(page.getByRole('link', { name: 'Family' })).toHaveCount(0);

	const res = await page.goto('/family');
	expect(res?.status()).toBe(403);

	const forged = await postForm(page.request, '/family?/add', {
		displayName: 'Sneaky',
		username: 'sneaky',
		role: 'parent',
		credentialKind: 'password',
		secret: 'sneaky password',
		confirmSecret: 'sneaky password'
	});
	expect(forged.status()).toBe(403);
});
