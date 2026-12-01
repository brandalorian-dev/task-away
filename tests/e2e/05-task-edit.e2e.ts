import { expect, test, type Page } from '@playwright/test';
import { child, postForm, signIn, signInAs } from './helpers';
import { closeDb, ensureCategory, localDate, seedTask, sql, taskByName } from './db';

test.describe.configure({ mode: 'serial' });
test.afterAll(closeDb);

async function openNewTask(page: Page, url: string | RegExp = '/tasks/new') {
	await page.getByRole('link', { name: '+ New task' }).click();
	await expect(page).toHaveURL(url);
}

test('a parent creates a task for a child with a due time and a new category', async ({ page }) => {
	await signIn(page);
	await openNewTask(page);

	// Spaces pass the browser's required check but are blank once trimmed on the server.
	await page.getByLabel('Name').fill('   ');
	await page.getByLabel('Details').fill('Front and back garden');
	await page.getByRole('button', { name: 'Add task' }).click();
	await expect(page.getByText('Give the task a name.')).toBeVisible();
	await expect(page.getByLabel('Details')).toHaveValue('Front and back garden');

	await page.getByLabel('Name').fill('Water plants');
	await page.getByLabel('Assigned to').selectOption({ label: child.name });
	await page.getByLabel('Or a new category').fill('Garden');
	await page.getByLabel('Due date').fill(localDate(1));
	await page.getByLabel('Time (optional)').fill('17:30');
	await page.getByRole('button', { name: 'Add task' }).click();

	await expect(page).toHaveURL('/?created=1');
	await expect(page.getByRole('status')).toHaveText('Task added.');
	const row = page.getByRole('listitem').filter({ hasText: 'Water plants' });
	await expect(row.getByText('Tomorrow, 5:30 PM')).toBeVisible();
	await expect(row.getByText('Garden')).toBeVisible();
});

test('new category names must be unique', async ({ page }) => {
	await signIn(page);
	await openNewTask(page);
	await page.getByLabel('Name').fill('Weed beds');
	await page.getByLabel('Or a new category').fill('garden');
	await page.getByRole('button', { name: 'Add task' }).click();
	await expect(page.getByText('A category with that name already exists.')).toBeVisible();
});

test('children create tasks only for themselves', async ({ page }) => {
	await signInAs(page, child.username, child.pin);
	await openNewTask(page);
	await expect(page.getByLabel('Assigned to')).toHaveCount(0);
	await page.getByLabel('Name').fill('Practice piano');
	await page.getByRole('button', { name: 'Add task' }).click();
	await expect(page.getByRole('status')).toHaveText('Task added.');
	await expect(page.getByRole('link', { name: 'Practice piano' })).toBeVisible();
});

test('a Supervised account creates a task with a new category, then edits its details', async ({
	page
}) => {
	await signInAs(page, child.username, child.pin);
	await openNewTask(page);
	await page.getByLabel('Name').fill('Practice drums');
	await page.getByLabel('Or a new category').fill('Music');
	await page.getByRole('button', { name: 'Add task' }).click();
	await expect(page.getByRole('status')).toHaveText('Task added.');
	const row = page.getByRole('listitem').filter({ hasText: 'Practice drums' });
	await expect(row.getByText('Music')).toBeVisible();

	// Their own task: name, details, and due date are editable (D13).
	const task = await taskByName('Practice drums');
	await page.goto(`/tasks/${task.id}`);
	await page.getByLabel('Name').fill('Practice drums (20 min)');
	await page.getByLabel('Details').fill('Scales first');
	await page.getByLabel('Due date').fill(localDate(2));
	await page.getByRole('button', { name: 'Save changes' }).click();
	await expect(page.getByRole('status')).toHaveText('Saved.');
	await expect(page.getByRole('heading', { name: 'Practice drums (20 min)' })).toBeVisible();
	await expect(page.getByLabel('Details')).toHaveValue('Scales first');
});

test('the list opens a task in a drawer for editing, and Escape closes it', async ({ page }) => {
	await signIn(page);
	await page.getByRole('link', { name: 'Water plants' }).click();
	await expect(page.getByRole('dialog', { name: 'Water plants' })).toBeVisible();
	// The drawer is named after the task, so after renaming it locate it by role.
	const drawer = page.getByRole('dialog');
	await expect(page).toHaveURL(/\/tasks\/[0-9a-f-]+$/);

	await drawer.getByLabel('Name').fill('Water the plants');
	await drawer.getByRole('button', { name: 'Save changes' }).click();
	await expect(page.getByText('Saved.')).toBeVisible();
	await expect(drawer.getByRole('heading', { name: 'Water the plants' })).toBeVisible();

	await page.keyboard.press('Escape');
	await expect(drawer).toBeHidden();
	await expect(page).toHaveURL('/');
	await expect(page.getByRole('link', { name: 'Water the plants' })).toBeVisible();
});

test('the task page works on its own, without JavaScript', async ({ browser }) => {
	const context = await browser.newContext({ javaScriptEnabled: false });
	const page = await context.newPage();
	await signIn(page);
	const task = await taskByName('Water the plants');
	await page.goto(`/tasks/${task.id}`);
	await page.getByLabel('Due date').fill('');
	await page.getByLabel('Time (optional)').fill('');
	await page.getByRole('button', { name: 'Save changes' }).click();
	await expect(page.getByRole('status')).toHaveText('Saved.');
	// The due date was cleared: the header no longer shows one, and the input is empty.
	await expect(page.locator('article header').getByText(/^Due /)).toHaveCount(0);
	await expect(page.getByLabel('Due date')).toHaveValue('');
	await context.close();
});

test('children edit only status and category on tasks a parent assigned', async ({ page }) => {
	await signInAs(page, child.username, child.pin);
	const task = await taskByName('Math homework');
	await page.goto(`/tasks/${task.id}`);
	await expect(page.getByLabel('Name')).toHaveCount(0);
	await expect(page.getByText('Only a parent can change the name')).toBeVisible();
	await expect(page.getByRole('button', { name: 'Delete task' })).toHaveCount(0);

	await page.getByLabel('Category', { exact: true }).selectOption({ label: 'Chores' });
	await page.getByRole('button', { name: 'Save changes' }).click();
	await expect(page.getByRole('status')).toHaveText('Saved.');
	// The header shows the new category (the select below also contains it as an option).
	await expect(page.locator('article header').getByText('Chores')).toBeVisible();

	const fresh = await taskByName('Math homework');
	const forged = await postForm(page.request, `/tasks/${task.id}?/update`, {
		version: String(fresh.version),
		name: 'Skip homework'
	});
	expect(forged.status()).toBe(403);
});

test('saving over someone else’s change shows a conflict message', async ({ browser }) => {
	const task = await taskByName('Pack lunch');
	const [a, b] = await Promise.all([browser.newPage(), browser.newPage()]);
	for (const p of [a, b]) {
		await signIn(p);
		await p.goto(`/tasks/${task.id}`);
	}
	await a.getByLabel('Name').fill('Pack lunch (sandwich)');
	await a.getByRole('button', { name: 'Save changes' }).click();
	await expect(a.getByRole('status')).toHaveText('Saved.');

	await b.getByLabel('Name').fill('Pack lunch (wrap)');
	await b.getByRole('button', { name: 'Save changes' }).click();
	await expect(b.getByRole('alert')).toContainText('changed by someone else');
	await b.getByRole('link', { name: 'Reload this task' }).click();
	await expect(b.getByRole('heading', { name: 'Pack lunch (sandwich)' })).toBeVisible();
	await Promise.all([a.close(), b.close()]);
});

test('deleting a task can be undone', async ({ page }) => {
	await signIn(page);
	const task = await taskByName('Pay bills');
	await page.goto(`/tasks/${task.id}`);
	await page.getByRole('button', { name: 'Delete task' }).click();
	await expect(page).toHaveURL(/\?deleted=/);
	await expect(page.getByRole('status')).toContainText('Task deleted.');
	await expect(page.getByRole('link', { name: 'Pay bills' })).toHaveCount(0);
	expect((await page.request.get(`/tasks/${task.id}`)).status()).toBe(404);

	await page.getByRole('button', { name: 'Undo' }).click();
	await expect(page.getByRole('status')).toHaveText('Task restored.');
	await expect(page.getByRole('link', { name: 'Pay bills' })).toBeVisible();
});

test('after a conflict in the drawer, the fields show the latest version', async ({ page }) => {
	await signIn(page);
	await page.getByRole('link', { name: 'Science project' }).click();
	const drawer = page.getByRole('dialog');
	await drawer.getByLabel('Name').fill('My edit');
	// Someone else renames it meanwhile.
	await sql()`update task set name = 'Science fair', version = version + 1 where name = 'Science project'`;
	await drawer.getByRole('button', { name: 'Save changes' }).click();
	await expect(page.getByText('Someone else changed this task.')).toBeVisible();
	await expect(drawer.getByLabel('Name')).toHaveValue('Science fair');
	await sql()`update task set name = 'Science project', version = version + 1 where name = 'Science fair'`;
});

test('deleting from a filtered drawer keeps the filters, and Back does not reopen it', async ({
	page
}) => {
	await signIn(page);
	await page.getByRole('list', { name: 'Who filter' }).getByRole('link', { name: 'Robin' }).click();
	await expect(page).toHaveURL(/\?who=/);
	const filtered = new URL(page.url()).searchParams.get('who');
	await page.getByRole('link', { name: 'Walk the dog' }).click();
	await page.getByRole('dialog').getByRole('button', { name: 'Delete task' }).click();
	await expect(page.getByRole('status')).toContainText('Task deleted.');
	expect(new URL(page.url()).searchParams.get('who')).toBe(filtered);

	await page.goBack();
	await expect(page).toHaveURL(/\?who=[^&]+$/);
	await expect(page.getByRole('dialog')).toHaveCount(0);
	await page.goForward();

	await page.getByRole('button', { name: 'Undo' }).click();
	await expect(page.getByRole('status')).toHaveText('Task restored.');
	expect(new URL(page.url()).searchParams.get('who')).toBe(filtered);
	await expect(page.getByRole('link', { name: 'Walk the dog' })).toBeVisible();
});

test('saving a task in an archived category keeps its category', async ({ page }) => {
	await ensureCategory('Old stuff', 'slate');
	await seedTask({ name: 'Sort the attic', assignee: child.username, category: 'Old stuff' });
	await sql()`update category set is_archived = true where name = 'Old stuff'`;
	await signIn(page);
	const task = await taskByName('Sort the attic');
	await page.goto(`/tasks/${task.id}`);
	await expect(page.getByLabel('Category', { exact: true })).toHaveValue(/.+/);
	await page.getByLabel('Details').fill('Boxes by the window');
	await page.getByRole('button', { name: 'Save changes' }).click();
	await expect(page.getByRole('status')).toHaveText('Saved.');
	await expect(page.locator('article header').getByText('Old stuff')).toBeVisible();
});

test('clicking inside the drawer keeps it open; clicking the backdrop closes it', async ({
	page
}) => {
	// Tall enough that the panel has empty space below the form: that space is the <dialog>
	// element itself, which is what used to be mistaken for the backdrop.
	await page.setViewportSize({ width: 1280, height: 1600 });
	await signIn(page);
	await page.getByRole('link', { name: 'Science project' }).click();
	const drawer = page.getByRole('dialog', { name: 'Science project' });
	await drawer.getByLabel('Name').fill('Unsaved edit');
	const box = (await drawer.boundingBox())!;
	await page.mouse.click(box.x + 20, box.y + box.height - 5);
	await expect(drawer).toBeVisible();
	await expect(drawer.getByLabel('Name')).toHaveValue('Unsaved edit');
	await page.mouse.click(5, 5);
	await expect(drawer).toBeHidden();
	await expect(page).toHaveURL('/');
});

async function filterByRobin(page: Page) {
	await page.getByRole('list', { name: 'Who filter' }).getByRole('link', { name: 'Robin' }).click();
	await expect(page).toHaveURL(/\?who=/);
	return new URL(page.url()).searchParams.get('who');
}

test('New task returns to the filtered list it was opened from', async ({ page }) => {
	await signIn(page);
	const who = await filterByRobin(page);
	await openNewTask(page, /\/tasks\/new\?for=.+&list=/);
	await expect(page.getByLabel('Assigned to')).toHaveValue(who!);
	await page.getByLabel('Name').fill('Feed the fish');
	await page.getByRole('button', { name: 'Add task' }).click();
	await expect(page.getByRole('status')).toHaveText('Task added.');
	const url = new URL(page.url());
	expect(url.searchParams.get('who')).toBe(who);
	expect(url.searchParams.get('created')).toBe('1');
	await expect(page.getByRole('link', { name: 'Feed the fish' })).toBeVisible();
});

test('the full task page keeps the list filters through save, back, and delete', async ({
	page
}) => {
	await signIn(page);
	const who = await filterByRobin(page);
	const href = await page.getByRole('link', { name: 'Feed the fish' }).getAttribute('href');
	await page.goto(href!);
	await page.getByLabel('Details').fill('Two pinches');
	await page.getByRole('button', { name: 'Save changes' }).click();
	await expect(page.getByRole('status')).toHaveText('Saved.');
	await expect(page.getByRole('link', { name: '← All tasks' })).toHaveAttribute(
		'href',
		`/?who=${who}`
	);
	await page.getByRole('button', { name: 'Delete task' }).click();
	await expect(page.getByRole('status')).toContainText('Task deleted.');
	expect(new URL(page.url()).searchParams.get('who')).toBe(who);
});

test('a task that vanishes while open in the drawer returns to the filtered list', async ({
	page
}) => {
	await signIn(page);
	const who = await filterByRobin(page);
	await page.getByRole('link', { name: 'Walk the dog' }).click();
	await expect(page.getByRole('dialog', { name: 'Walk the dog' })).toBeVisible();
	await sql()`update task set deleted_at = now() where name = 'Walk the dog'`;
	try {
		await page.getByRole('dialog').getByRole('button', { name: 'Save changes' }).click();
		await expect(page.getByText('That task has changed or is no longer yours.')).toBeVisible();
		await expect(page.getByRole('dialog')).toHaveCount(0);
		expect(new URL(page.url()).searchParams.get('who')).toBe(who);
	} finally {
		await sql()`update task set deleted_at = null where name = 'Walk the dog'`;
	}
});

test('an update without a version is a bad request, not a conflict', async ({ page }) => {
	await signIn(page);
	const task = await taskByName('Science project');
	const res = await postForm(page.request, `/tasks/${task.id}?/update`, { name: 'x' });
	expect(res.status()).toBe(400);
});

test('children cannot open a sibling’s task', async ({ page }) => {
	await signInAs(page, child.username, child.pin);
	const task = await taskByName('Walk the dog');
	expect((await page.goto(`/tasks/${task.id}`))?.status()).toBe(404);
	expect((await page.goto('/tasks/not-a-uuid'))?.status()).toBe(404);
});

test('the drawer fits a phone screen', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await signIn(page);
	await page.getByRole('link', { name: 'Science project' }).click();
	await expect(page.getByRole('dialog', { name: 'Science project' })).toBeVisible();
	const overflow = await page.getByRole('dialog').evaluate((el) => el.scrollWidth - el.clientWidth);
	expect(overflow).toBe(0);
});
