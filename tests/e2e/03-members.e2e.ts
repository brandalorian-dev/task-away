import { expect, test, type Page } from '@playwright/test';
import { BASE_URL, child, parent, postForm, signIn, signInAs, signOut } from './helpers';

test.describe.configure({ mode: 'serial' });

/** A Member account added here; it oversees the child (M1-D14). */
const member = { name: 'Jordan', username: 'jordan', password: 'jordan password 1' };

async function openAddForm(page: Page) {
	await page.getByText('Add a member').click();
}

test('an Admin adds a Supervised member with a PIN, who can then sign in', async ({ page }) => {
	await signIn(page);
	await page
		.getByRole('navigation', { name: 'Main' })
		.first()
		.getByRole('link', { name: 'Members' })
		.click();
	await expect(page).toHaveURL('/members');
	await expect(page.getByRole('heading', { name: 'Household members' })).toBeVisible();
	await expect(page.getByRole('list', { name: 'Household members' })).toContainText(parent.name);

	await openAddForm(page);
	await page.getByLabel('Display name').fill(child.name);
	await page.getByLabel('Username').fill(child.username);
	await page.getByRole('radio', { name: /^Supervised/ }).check();
	await page.getByRole('radio', { name: 'PIN' }).check();
	await page.locator('input[name="secret"]').fill('12345'); // too short
	await page.getByLabel('Confirm pin').fill('12345');
	await page.getByRole('button', { name: 'Add member' }).click();
	await expect(page.getByText('PINs are 6–12 digits.')).toBeVisible();

	await page.locator('input[name="secret"]').fill(child.pin);
	await page.getByLabel('Confirm pin').fill(child.pin);
	await page.getByRole('button', { name: 'Add member' }).click();
	await expect(page.getByRole('status')).toHaveText(`Added ${child.name}. They can sign in now.`);
	const list = page.getByRole('list', { name: 'Household members' });
	await expect(list).toContainText(`@${child.username} · signs in with a PIN`);
	await expect(list.getByRole('listitem').filter({ hasText: child.name })).toContainText(
		'Supervised'
	);

	// Usernames are unique. The form reopens with the defaults (Supervised, PIN) selected again.
	await openAddForm(page);
	await expect(page.getByRole('radio', { name: /^Supervised/ })).toBeChecked();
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

test('switching back to Supervised after a failed Admin submit restores the PIN default', async ({
	page
}) => {
	await signIn(page);
	await page.goto('/members');
	await openAddForm(page);
	await page.getByLabel('Display name').fill('Taylor');
	await page.getByLabel('Username').fill('taylor');
	await page.getByRole('radio', { name: /^Admin/ }).check();
	await page.locator('input[name="secret"]').fill('short');
	await page.getByLabel('Confirm password').fill('short');
	await page.getByRole('button', { name: 'Add member' }).click();
	await expect(page.getByText('At least 8 characters.', { exact: true })).toBeVisible();

	await page.getByRole('radio', { name: /^Supervised/ }).check();
	await expect(page.getByRole('radio', { name: 'PIN' })).toBeChecked();
	await signOut(page);
});

test('an Admin adds a Member and makes them an overseer of the child', async ({ page }) => {
	await signIn(page);
	await page.goto('/members');
	await openAddForm(page);
	await page.getByLabel('Display name').fill(member.name);
	await page.getByLabel('Username').fill(member.username);
	await page.getByRole('radio', { name: /^Member/ }).check();
	await page.locator('input[name="secret"]').fill(member.password);
	await page.getByLabel('Confirm password').fill(member.password);
	await page.getByRole('button', { name: 'Add member' }).click();
	await expect(page.getByRole('status')).toHaveText(`Added ${member.name}. They can sign in now.`);

	await page.getByRole('link', { name: `Edit ${child.name}` }).click();
	await expect(page.getByRole('heading', { name: child.name })).toBeVisible();
	await expect(page.getByText('signs in with a PIN, so they stay Supervised')).toBeVisible();
	await page.getByRole('checkbox', { name: member.name }).check();
	// Switching to Admin hides the overseers; switching back keeps the tick (review fix).
	await page.getByRole('radio', { name: /^Admin/ }).check();
	await expect(page.getByRole('checkbox', { name: member.name })).toBeHidden();
	await page.getByRole('radio', { name: /^Supervised/ }).check();
	await expect(page.getByRole('checkbox', { name: member.name })).toBeChecked();
	await page.getByRole('button', { name: 'Save changes' }).click();
	await expect(page.getByRole('status')).toHaveText(`Saved changes for ${child.name}.`);
	await expect(page.getByRole('listitem').filter({ hasText: `@${child.username}` })).toContainText(
		`Overseen by ${member.name}`
	);

	// The add form caps overseers like the edit form, instead of failing in the database.
	const body = new URLSearchParams({
		displayName: 'Many',
		username: 'many',
		accessLevel: 'supervised',
		credentialKind: 'pin',
		secret: '135791',
		confirmSecret: '135791'
	});
	for (let i = 0; i < 101; i++) body.append('overseerIds', crypto.randomUUID());
	const capped = await page.request.post('/members?/add', {
		headers: {
			origin: BASE_URL,
			accept: 'text/html',
			'content-type': 'application/x-www-form-urlencoded'
		},
		data: body.toString(),
		maxRedirects: 0
	});
	expect(capped.status()).toBe(400);
	await signOut(page);
});

test('a Member sees and assigns only within the people they oversee', async ({ page }) => {
	await signInAs(page, member.username, member.password);
	await expect(page.getByRole('heading', { name: `Hi, ${member.name}` })).toBeVisible();
	await expect(page.getByRole('link', { name: 'Members' })).toHaveCount(0);
	expect((await page.goto('/members'))?.status()).toBe(403);

	await page.goto('/');
	// Oversight links stay on the server (review fix).
	const data = await page.request.get('/__data.json');
	expect(data.ok()).toBe(true);
	expect(await data.text()).not.toContain('oversees');
	const who = page.getByRole('list', { name: 'Who filter' });
	await expect(who.getByRole('link')).toHaveText(['Everyone', member.name, child.name]);

	await page.getByRole('link', { name: '+ New task' }).click();
	const picker = page.getByLabel('Assigned to');
	await expect(picker.locator('option')).toHaveText([member.name, child.name]);
	await page.getByLabel('Name').fill('Practice spelling');
	await picker.selectOption({ label: child.name });
	await page.getByRole('button', { name: 'Add task' }).click();
	await expect(page.getByRole('status')).toHaveText('Task added.');
	await expect(page.getByRole('link', { name: 'Practice spelling' })).toBeVisible();

	// Members can delete tasks of the people they oversee (this also keeps later files' lists tidy).
	await page.getByRole('link', { name: 'Practice spelling' }).click();
	await page.getByRole('dialog').getByRole('button', { name: 'Delete task' }).click();
	await expect(page.getByRole('status')).toContainText('Task deleted.');
	await signOut(page);
});

test('the household always keeps an Admin', async ({ page }) => {
	await signIn(page);
	await page.goto('/members');
	await page.getByRole('link', { name: `Edit ${parent.name}` }).click();
	await page.getByRole('radio', { name: /^Member/ }).check();
	await page.getByRole('button', { name: 'Save changes' }).click();
	await expect(page.getByText('The household needs at least one Admin.')).toBeVisible();
	await signOut(page);
});

test('without JavaScript, the edit page shows each member’s real level (review fix)', async ({
	browser
}) => {
	const context = await browser.newContext({ javaScriptEnabled: false });
	const page = await context.newPage();
	await signIn(page);
	await page.goto('/members');
	await page.getByRole('link', { name: `Edit ${member.name}` }).click();
	await expect(page.getByRole('radio', { name: /^Member/ })).toBeChecked();
	// Saving unchanged keeps the level instead of demoting to a default.
	await page.getByRole('button', { name: 'Save changes' }).click();
	await expect(page.getByRole('status')).toHaveText(`Saved changes for ${member.name}.`);
	await expect(page.getByRole('listitem').filter({ hasText: `@${member.username}` })).toContainText(
		'Member'
	);

	// An Admin's page still offers overseers, so a demotion and overseers fit in one save.
	await page.getByRole('link', { name: `Edit ${parent.name}` }).click();
	await expect(page.getByRole('radio', { name: /^Admin/ })).toBeChecked();
	await expect(page.getByRole('group', { name: 'Overseen by' })).toBeVisible();

	// The saved banner names real members only, never text from the URL.
	await page.goto('/members?saved=Everyone%20(now%20Admins)');
	await expect(page.getByText('Saved changes for')).toHaveCount(0);
	await context.close();
});

test('Supervised accounts cannot see or use the Members page', async ({ page }) => {
	await signInAs(page, child.username, child.pin);
	await expect(page.getByRole('link', { name: 'Members' })).toHaveCount(0);

	expect((await page.goto('/members'))?.status()).toBe(403);
	// The old address redirects to the new page (and is refused the same way).
	const old = await page.goto('/family');
	expect(old?.status()).toBe(403);
	expect(new URL(page.url()).pathname).toBe('/members');

	const forged = await postForm(page.request, '/members?/add', {
		displayName: 'Sneaky',
		username: 'sneaky',
		accessLevel: 'admin',
		credentialKind: 'password',
		secret: 'sneaky password',
		confirmSecret: 'sneaky password'
	});
	expect(forged.status()).toBe(403);
});
