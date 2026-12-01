import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { child, parent, signIn, signInAs } from './helpers';
import { closeDb, sql, taskByName } from './db';

test.describe.configure({ mode: 'serial' });

// One signed-in session per person for the whole file: sign-ins count toward the per-username
// limit (see helpers.ts), so tests reuse these instead of signing in again.
let parentContext: BrowserContext;
let childContext: BrowserContext;

async function session(browser: Browser, signInFn: (page: Page) => Promise<void>) {
	const context = await browser.newContext();
	await signInFn(await context.newPage());
	return context;
}

async function pageFor(context: BrowserContext, path = '/') {
	const page = await context.newPage();
	await page.goto(path);
	return page;
}

test.beforeAll(async ({ browser }) => {
	parentContext = await session(browser, (p) => signIn(p));
	childContext = await session(browser, (p) => signInAs(p, child.username, child.pin));
});

test.afterAll(async () => {
	await Promise.all([parentContext?.close(), childContext?.close()]);
	await closeDb();
});

const TASK = 'Tidy the desk';

test('a parent comments from the drawer; links are clickable and the box clears', async () => {
	const page = await pageFor(parentContext, '/tasks/new');
	await page.getByLabel('Name').fill(TASK);
	await page.getByLabel('Assigned to').selectOption({ label: child.name });
	await page.getByRole('button', { name: 'Add task' }).click();
	await expect(page.getByRole('status')).toHaveText('Task added.');

	await page.getByRole('link', { name: TASK }).click();
	const drawer = page.getByRole('dialog', { name: TASK });
	await expect(drawer.getByText('No comments yet.')).toBeVisible();

	// Spaces pass the browser's required check but are blank once trimmed.
	await drawer.getByLabel('Add a comment').fill('   ');
	await drawer.getByRole('button', { name: 'Add comment' }).click();
	await expect(drawer.getByText('Write a comment first.')).toBeVisible();

	await drawer.getByLabel('Add a comment').fill('Guide: https://example.org/desk.\nThanks!');
	await drawer.getByRole('button', { name: 'Add comment' }).click();
	await expect(page.getByText('Comment added.')).toBeVisible();
	const comment = drawer.getByRole('listitem', { name: `Comment by ${parent.name}` });
	const link = comment.getByRole('link', { name: 'https://example.org/desk' });
	await expect(link).toHaveAttribute('target', '_blank');
	await expect(link).toHaveAttribute('rel', /noopener/);
	await expect(comment).toContainText('Thanks!');
	await expect(drawer.getByLabel('Add a comment')).toHaveValue('');
	await expect(drawer.getByText('Write a comment first.')).toHaveCount(0);
	await page.close();
});

test('a child comments on their task and edits their own comment, not others', async () => {
	const task = await taskByName(TASK);
	const page = await pageFor(childContext, `/tasks/${task.id}`);
	const theirs = page.getByRole('listitem', { name: `Comment by ${parent.name}` });
	await expect(theirs.getByRole('button', { name: /Delete/ })).toHaveCount(0);
	await expect(theirs.getByText('Edit')).toHaveCount(0);

	await page.getByLabel('Add a comment').fill('On it');
	await page.getByRole('button', { name: 'Add comment' }).click();
	const mine = page.getByRole('listitem', { name: `Comment by ${child.name}` });
	await expect(mine).toContainText('On it');
	await expect(page).toHaveURL(/#comments$/);

	await mine.getByText('Edit', { exact: true }).click();
	await mine.getByLabel(`Edit comment by ${child.name}`).fill('On it, done by 5');
	await mine.getByRole('button', { name: 'Save comment' }).click();
	await expect(mine).toContainText('On it, done by 5');
	await expect(mine).toContainText('edited');
	await page.close();
});

test('a parent deletes a child’s comment, which leaves a placeholder', async () => {
	const task = await taskByName(TASK);
	const page = await pageFor(parentContext, `/tasks/${task.id}`);
	const childComment = page.getByRole('listitem', { name: `Comment by ${child.name}` });
	await childComment.getByRole('button', { name: `Delete comment by ${child.name}` }).click();
	await expect(childComment).toContainText('Comment deleted');
	await expect(childComment).not.toContainText('done by 5');
	await expect(page.getByRole('heading', { name: 'Comments' })).toContainText('(1)');
	await page.close();
});

test('deleting a comment someone already deleted explains instead of erroring', async () => {
	const page = await pageFor(parentContext);
	await page.getByRole('link', { name: TASK }).click();
	const drawer = page.getByRole('dialog', { name: TASK });
	await expect(
		drawer.getByRole('button', { name: `Delete comment by ${parent.name}` })
	).toBeVisible();
	await sql()`update comment set deleted_at = now() where body like 'Guide:%'`;
	await drawer.getByRole('button', { name: `Delete comment by ${parent.name}` }).click();
	await expect(page.getByText('That comment was already deleted.')).toBeVisible();
	await expect(drawer).toBeVisible();
	await expect(drawer.getByRole('listitem', { name: `Comment by ${parent.name}` })).toContainText(
		'Comment deleted'
	);
	await page.close();
});

test('history lists each change with names, newest first, and updates after a save', async () => {
	const page = await pageFor(parentContext);
	await page.getByRole('link', { name: TASK }).click();
	const drawer = page.getByRole('dialog', { name: TASK });
	await drawer.getByLabel('Status').selectOption({ label: 'In Progress' });
	await drawer.getByRole('button', { name: 'Save changes' }).click();
	await expect(page.getByText('Saved.')).toBeVisible();

	await drawer.getByText(/^History/).click();
	const items = drawer.locator('details ol > li');
	await expect(items.first()).toContainText(
		`${parent.name} changed the status from To Do to In Progress`
	);
	await expect(items.last()).toContainText(`${parent.name} created this task for ${child.name}`);
	await expect(drawer.locator('details ol')).toContainText(`${child.name} edited a comment`);
	await expect(drawer.locator('details ol')).toContainText(`${parent.name} deleted a comment`);
	await page.close();
});

test('comments work without JavaScript', async ({ browser }) => {
	const context = await browser.newContext({
		javaScriptEnabled: false,
		storageState: await parentContext.storageState()
	});
	const task = await taskByName(TASK);
	const page = await pageFor(context, `/tasks/${task.id}`);
	await page.getByLabel('Add a comment').fill('Checked it, looks great');
	await page.getByRole('button', { name: 'Add comment' }).click();
	await expect(page).toHaveURL(new RegExp(`/tasks/${task.id}#comments$`));
	await expect(page.getByText('Checked it, looks great')).toBeVisible();
	await context.close();
});

test('changes to other comments keep drafts in progress (review fix)', async () => {
	const page = await pageFor(parentContext);
	await page.getByRole('link', { name: TASK }).click();
	const drawer = page.getByRole('dialog', { name: TASK });
	for (const body of ['First note', 'Second note']) {
		await drawer.getByLabel('Add a comment').fill(body);
		await drawer.getByRole('button', { name: 'Add comment' }).click();
		await expect(drawer.getByRole('paragraph').filter({ hasText: body })).toBeVisible();
	}
	const byText = (text: string) =>
		drawer.getByRole('listitem', { name: `Comment by ${parent.name}` }).filter({ hasText: text });

	await drawer.getByLabel('Add a comment').fill('Half-written');
	const first = byText('First note');
	await first.getByText('Edit', { exact: true }).click();
	await first.getByLabel(`Edit comment by ${parent.name}`).fill('First note, revised');

	await byText('Second note')
		.getByRole('button', { name: `Delete comment by ${parent.name}` })
		.click();
	await expect(page.getByText('Comment deleted.')).toBeVisible();
	await expect(drawer.getByRole('paragraph').filter({ hasText: 'Second note' })).toHaveCount(0);
	await expect(drawer.getByLabel('Add a comment')).toHaveValue('Half-written');
	await expect(first.getByLabel(`Edit comment by ${parent.name}`)).toHaveValue(
		'First note, revised'
	);
	await page.close();
});

test('on the full page, a comment deleted meanwhile is shown as deleted (review fix)', async () => {
	const task = await taskByName(TASK);
	const page = await pageFor(parentContext, `/tasks/${task.id}`);
	const comment = page
		.getByRole('listitem', { name: `Comment by ${parent.name}` })
		.filter({ hasText: 'First note' });
	await expect(comment).toBeVisible();
	await sql()`update comment set deleted_at = now() where body = 'First note'`;
	const target = page
		.getByRole('listitem', { name: `Comment by ${parent.name}` })
		.nth(await commentIndex(page, 'First note'));
	await comment.getByRole('button', { name: `Delete comment by ${parent.name}` }).click();
	await expect(page.getByText('That comment was already deleted.')).toBeVisible();
	await expect(target).toContainText('Comment deleted');
	await expect(target.getByRole('button')).toHaveCount(0);
	await page.close();
});

/** Position of a comment among the parent's comments (stable once its text is gone). */
async function commentIndex(page: Page, text: string) {
	const texts = await page
		.getByRole('listitem', { name: `Comment by ${parent.name}` })
		.allTextContents();
	return texts.findIndex((t) => t.includes(text));
}
