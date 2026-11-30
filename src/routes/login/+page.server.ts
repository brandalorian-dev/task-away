import { fail, redirect } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import type { Actions, PageServerLoad } from './$types';
import { db } from '#lib/server/db/index.ts';
import { user } from '#lib/server/db/schema.ts';
import { burnVerifyTime, verifyPassword } from '#lib/server/auth/password.ts';
import { getTrustedDevice, trustDevice } from '#lib/server/auth/device.ts';
import { createSession, invalidateSession, setSessionCookie } from '#lib/server/auth/session.ts';
import { deviceLimiter, loginLimiter, usernameLimiter } from '#lib/server/auth/rate-limit.ts';
import { safeRedirect } from '#lib/server/redirect.ts';
import { formText, loginSchema } from '#lib/shared/validation.ts';

export const load: PageServerLoad = ({ locals, url }) => {
	if (locals.user) redirect(303, safeRedirect(url.searchParams.get('redirectTo'), url.origin));
};

const INVALID = 'Incorrect username or password.';

export const actions: Actions = {
	default: async ({ request, cookies, url, locals, getClientAddress }) => {
		const form = await request.formData();
		const parsed = loginSchema.safeParse(Object.fromEntries(form));
		const username = formText(form, 'username');
		if (!parsed.success) return fail(400, { username, error: INVALID });

		const [account] = await db
			.select({ id: user.id, passwordHash: user.passwordHash, isActive: user.isActive })
			.from(user)
			.where(eq(user.username, parsed.data.username));

		// Trusted devices get their own limit and skip the shared ones, so lockouts caused by others
		// (even on the same home network) don't block a browser the user already signs in from.
		const deviceId = account ? await getTrustedDevice(cookies, account.id) : null;
		const allowed = deviceId
			? deviceLimiter.consume(deviceId)
			: [
					loginLimiter.consume(`${parsed.data.username}|${getClientAddress()}`),
					usernameLimiter.consume(parsed.data.username)
				].every(Boolean);
		if (!allowed) {
			return fail(429, { username, error: 'Too many attempts. Try again in a few minutes.' });
		}

		if (!account) {
			await burnVerifyTime(parsed.data.password);
			return fail(400, { username, error: INVALID });
		}
		if (!(await verifyPassword(account.passwordHash, parsed.data.password)) || !account.isActive) {
			return fail(400, { username, error: INVALID });
		}

		// Limiters are deliberately not reset on success: that would hand an attacker sharing the
		// same address or username a fresh budget every time the real user signs in.
		if (locals.session) await invalidateSession(locals.session.id);
		const { token, expiresAt } = await createSession(account.id, request.headers.get('user-agent'));
		setSessionCookie(cookies, url, token, expiresAt);
		if (!deviceId) await trustDevice(cookies, url, account.id);
		redirect(303, safeRedirect(url.searchParams.get('redirectTo'), url.origin));
	}
};
