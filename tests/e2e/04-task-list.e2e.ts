import { expect, test, type Page } from '@playwright/test';
import { child, parent, postForm, signIn, signInAs } from './helpers';
import {
	avoidMidnight,
	closeDb,
	ensureCategory,
	ensureChild,
	seedTask,
	sql,
	taskByName,
	userId
} from './db';

test.describe.configure({ mode: 'serial' });

test.beforeAll(async () => {
	test.setTimeout(10 * 60_000); // avoidMidnight() may wait a few minutes
	await avoidMidnight();
	await ensureChild('robin', 'Robin');
	await ensureCategory('Chores', 'green');
	await ensureCategory('School', 'blue');
	await seedTask({
		name: 'Take out trash',
		assignee: child.username,
		dueInDays: -1,
		category: 'Chores'
	});
	await seedTask({
		name: 'Math homework',
		assignee: child.username,
		dueInDays: 0,
		category: 'School'
	});
	await seedTask({ name: 'Pack lunch', assignee: child.username, dueInDays: 1 });
	await seedTask({
		name: 'Science project',
		assignee: child.username,
		dueInDays: 20,
		category: 'School'
	});
	await seedTask({ name: 'Read a book', assignee: child.username });
	await seedTask({ name: 'Walk the dog', assignee: 'robin', dueInDays: 0, category: 'Chores' });
	await seedTask({ name: 'Pay bills', assignee: parent.username, dueInDays: 0 });
	await seedTask({ name: 'Old chore', assignee: child.username, completedDaysAgo: 5 });
});

test.afterAll(closeDb);

/** Task names per section heading, in page order. */
async function sections(page: Page) {
	return page.locator('main section[aria-labelledby]').evaluateAll((els) =>
		els.map((el) => ({
			title: el.querySelector('h2')?.firstChild?.textContent?.trim(),
			tasks: [...el.querySelectorAll('li p.font-medium')].map((p) => p.textContent?.trim())
		}))
	);
}

test('parents see every task grouped by when it is due', async ({ page }) => {
	await signIn(page);
	expect(await sections(page)).toEqual([
		{ title: 'Overdue', tasks: ['Take out trash'] },
		{
			title: 'Today',
			tasks: expect.arrayContaining(['Math homework', 'Walk the dog', 'Pay bills'])
		},
		{ title: 'Tomorrow', tasks: ['Pack lunch'] },
		{ title: 'Later', tasks: ['Science project'] },
		{ title: 'No due date', tasks: ['Read a book'] }
	]);
	const trash = page.getByRole('listitem').filter({ hasText: 'Take out trash' });
	await expect(trash.getByText('Overdue', { exact: true })).toBeVisible();
	await expect(trash.getByText('Yesterday')).toBeVisible();
	await expect(trash.getByText('Chores')).toBeVisible();
	await expect(trash.getByText(`Assigned to ${child.name}`)).toBeAttached();
	await expect(page.getByText('Old chore')).toHaveCount(0);
});

test('parents filter by person and category, and filters live in the URL', async ({ page }) => {
	await signIn(page);
	const who = page.getByRole('list', { name: 'Who filter' });
	await who.getByRole('link', { name: 'Robin' }).click();
	await expect(page).toHaveURL(/\?who=/);
	expect((await sections(page)).flatMap((s) => s.tasks)).toEqual(['Walk the dog']);
	// One person's list doesn't repeat their avatar on every row.
	await expect(page.getByText('Assigned to Robin')).toHaveCount(0);

	await who.getByRole('link', { name: 'Everyone' }).click();
	await page
		.getByRole('list', { name: 'Category filter' })
		.getByRole('link', { name: 'Chores' })
		.click();
	await expect(page).toHaveURL(/category=/);
	expect((await sections(page)).flatMap((s) => s.tasks).sort()).toEqual([
		'Take out trash',
		'Walk the dog'
	]);

	await page.goto('/?who=00000000-0000-4000-8000-000000000000');
	await expect(page.getByText('No tasks match these filters.')).toBeVisible();
	await page.getByRole('link', { name: 'Clear filters' }).click();
	await expect(page).toHaveURL('/');
});

test('children see only their own tasks and can tick them off and back', async ({ page }) => {
	await signInAs(page, child.username, child.pin);
	await expect(page.getByRole('list', { name: 'Who filter' })).toHaveCount(0);
	await expect(page.getByText('Walk the dog')).toHaveCount(0);
	await expect(page.getByText('Pay bills')).toHaveCount(0);

	await page.getByRole('checkbox', { name: 'Math homework' }).click();
	const done = page.locator('section[aria-labelledby="section-completed"]');
	await expect(done.getByRole('heading')).toContainText('Done today');
	await expect(done.locator('p.font-medium', { hasText: 'Math homework' })).toHaveClass(
		/line-through/
	);
	await expect(page.getByRole('checkbox', { name: 'Math homework' })).toBeChecked();

	await page.getByRole('checkbox', { name: 'Math homework' }).click();
	await expect(done).toHaveCount(0);
	expect((await sections(page)).find((s) => s.title === 'Today')?.tasks).toEqual(['Math homework']);
});

test('the Done toggle works without JavaScript', async ({ browser }) => {
	const context = await browser.newContext({ javaScriptEnabled: false });
	const page = await context.newPage();
	await signInAs(page, child.username, child.pin);
	await page.getByRole('checkbox', { name: 'Pack lunch' }).click();
	await expect(
		page.locator('section[aria-labelledby="section-completed"]').getByText('Pack lunch')
	).toBeVisible();
	await page.getByRole('checkbox', { name: 'Pack lunch' }).click();
	await expect(page.locator('section[aria-labelledby="section-completed"]')).toHaveCount(0);
	await context.close();
});

test('a no-JavaScript toggle keeps the current filters', async ({ browser }) => {
	const context = await browser.newContext({ javaScriptEnabled: false });
	const page = await context.newPage();
	await signInAs(page, child.username, child.pin);
	await page
		.getByRole('list', { name: 'Category filter' })
		.getByRole('link', { name: 'School' })
		.click();
	await expect(page).toHaveURL(/\?category=/);
	const filtered = page.url();

	await page.getByRole('checkbox', { name: 'Science project' }).click();
	await expect(page).toHaveURL(filtered);
	expect((await sections(page)).flatMap((s) => s.tasks)).toEqual([
		'Math homework',
		'Science project'
	]);
	const hrefs = await page.locator('a').evaluateAll((as) => as.map((a) => a.getAttribute('href')));
	expect(hrefs.filter((h) => h?.includes('toggle'))).toEqual([]);

	await page.getByRole('checkbox', { name: 'Science project' }).click();
	await expect(page).toHaveURL(filtered);
	await context.close();
});

test('the Done status filter shows every completed task, not just today’s', async ({ page }) => {
	await signIn(page);
	await page
		.getByRole('list', { name: 'Status filter' })
		.getByRole('link', { name: 'Done' })
		.click();
	await expect(page).toHaveURL(/status=/);
	await expect(
		page.locator('section[aria-labelledby="section-completed"]').getByText('Old chore')
	).toBeVisible();
	await expect(page.getByRole('link', { name: 'Hide older completed tasks' })).toHaveCount(0);
});

test('older completed tasks appear with "Show completed tasks"', async ({ page }) => {
	await signInAs(page, child.username, child.pin);
	await expect(page.getByText('Old chore')).toHaveCount(0);
	await page.getByRole('link', { name: 'Show completed tasks' }).click();
	await expect(page).toHaveURL(/completed=all/);
	await expect(
		page.locator('section[aria-labelledby="section-completed"]').getByText('Old chore')
	).toBeVisible();
	await page.getByRole('link', { name: 'Hide older completed tasks' }).click();
	await expect(page.getByText('Old chore')).toHaveCount(0);
});

test('the server rejects toggles on hidden tasks and stale versions', async ({ page }) => {
	await signInAs(page, child.username, child.pin);
	const siblings = await taskByName('Walk the dog');
	const hidden = await postForm(page.request, '/?/toggle', {
		taskId: siblings.id,
		version: String(siblings.version),
		done: 'true'
	});
	expect(hidden.status()).toBe(404);

	const mine = await taskByName('Read a book');
	const stale = await postForm(page.request, '/?/toggle', {
		taskId: mine.id,
		version: String(mine.version + 5),
		done: 'true'
	});
	expect(stale.status()).toBe(409);
});

test('ticking a task that changed meanwhile refreshes the list instead of erroring', async ({
	page
}) => {
	await signInAs(page, child.username, child.pin);
	await expect(page.getByRole('checkbox', { name: 'Read a book' })).toBeVisible();
	// A parent reassigns the task while the child's list is open.
	await sql()`update task set assignee_id = ${await userId('robin')} where name = 'Read a book'`;

	await page.getByRole('checkbox', { name: 'Read a book' }).click();
	await expect(page.getByText('That task has changed or is no longer yours.')).toBeVisible();
	await expect(page.getByRole('heading', { name: 'My tasks' })).toBeVisible();
	await expect(page.getByRole('checkbox', { name: 'Read a book' })).toHaveCount(0);
	await sql()`update task set assignee_id = ${await userId(child.username)} where name = 'Read a book'`;
});

test('ticking a task done in a status-filtered view keeps it on screen', async ({ page }) => {
	await signIn(page);
	await page
		.getByRole('list', { name: 'Status filter' })
		.getByRole('link', { name: 'To Do' })
		.click();
	await expect(page).toHaveURL(/status=/);
	await page.getByRole('checkbox', { name: 'Pay bills' }).click();
	const done = page.locator('section[aria-labelledby="section-completed"]');
	await expect(done.getByText('Pay bills')).toBeVisible();
	await page.getByRole('checkbox', { name: 'Pay bills' }).click();
	await expect(done.getByText('Pay bills')).toHaveCount(0);
});

test('paging past the last completed task says so', async ({ page }) => {
	await signIn(page);
	await page
		.getByRole('list', { name: 'Status filter' })
		.getByRole('link', { name: 'Done' })
		.click();
	await expect(page).toHaveURL(/status=/);
	await page.goto(`${page.url()}&page=99`);
	await expect(page.getByText('No more completed tasks.')).toBeVisible();
	await page.getByRole('link', { name: 'Back to the first page' }).click();
	await expect(page.getByText('Old chore')).toBeVisible();
	expect((await page.goto('/?page=Infinity'))?.status()).toBe(200);
});

test('the list fits a phone screen', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await signIn(page);
	await expect(page.getByRole('heading', { name: 'Overdue' })).toBeVisible();
	const overflow = await page.evaluate(
		() => document.documentElement.scrollWidth - document.documentElement.clientWidth
	);
	expect(overflow).toBe(0);
});
