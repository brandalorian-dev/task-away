import { expect, test } from '@playwright/test';
import { BASE_URL, parent, postForm, signIn, signOut } from './helpers';
import { USERNAME_LIMIT } from './limits';

// Runs last (99-*): it locks the username for untrusted browsers for the rest of the run.
test('a browser trusted by signing in can still sign in while others lock the username', async ({
	browser,
	playwright
}) => {
	// A brand-new browser: no device cookie until it signs in successfully.
	const trusted = await browser.newContext();
	expect((await trusted.cookies()).some((c) => c.name === 'ta_device')).toBe(false);
	const trustedPage = await trusted.newPage();
	await signIn(trustedPage);
	await expect(trustedPage.getByRole('heading', { name: `Hi, ${parent.name}` })).toBeVisible();
	const device = (await trusted.cookies()).find((c) => c.name === 'ta_device');
	expect(device, 'signing in should mark the browser as trusted').toBeDefined();
	expect(device?.httpOnly).toBe(true);
	await signOut(trustedPage);

	// Someone else exhausts the per-username cap from untrusted browsers.
	const attacker = await playwright.request.newContext({ baseURL: BASE_URL });
	for (let i = 0; i < USERNAME_LIMIT; i++) {
		await postForm(attacker, '/login', { username: parent.username, password: `guess ${i}` });
	}
	const blocked = await postForm(attacker, '/login', {
		username: parent.username,
		password: parent.password
	});
	expect(blocked.status()).toBe(429);
	await attacker.dispose();

	// The owner's trusted browser is unaffected.
	await signIn(trustedPage);
	await expect(trustedPage.getByRole('heading', { name: `Hi, ${parent.name}` })).toBeVisible();
	await trusted.close();
});
