import { expect, test } from '@playwright/test';
import { BASE_URL, parent, postForm, signIn, signOut } from './helpers';

// Runs last (99-*): it locks the username for untrusted browsers for the rest of the run.
test('a trusted device can sign in while others have locked the username', async ({
	browser,
	playwright
}) => {
	const trusted = await browser.newContext();
	const trustedPage = await trusted.newPage();
	await signIn(trustedPage);
	await expect(trustedPage.getByRole('heading', { name: `Hi, ${parent.name}` })).toBeVisible();
	await signOut(trustedPage);

	const attacker = await playwright.request.newContext({ baseURL: BASE_URL });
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
