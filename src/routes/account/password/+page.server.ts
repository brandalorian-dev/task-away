import { fail, redirect } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import type { Actions, PageServerLoad } from './$types';
import { db } from '#lib/server/db/index.ts';
import { user } from '#lib/server/db/schema.ts';
import { hashPassword, verifyPassword } from '#lib/server/auth/password.ts';
import { passwordChangeLimiter } from '#lib/server/auth/rate-limit.ts';
import {
	createSession,
	invalidateUserSessions,
	setSessionCookie
} from '#lib/server/auth/session.ts';
import { changePasswordSchema, fieldErrors, type FieldErrors } from '#lib/shared/validation.ts';

export const load: PageServerLoad = ({ locals }) => ({
	required: locals.user?.mustChangePassword ?? false
});

export const actions: Actions = {
	default: async ({ request, cookies, url, locals }) => {
		const actor = locals.user;
		if (!actor || !locals.session) redirect(303, '/login');

		const parsed = changePasswordSchema.safeParse(Object.fromEntries(await request.formData()));
		if (!parsed.success) return fail(400, { errors: fieldErrors(parsed.error) });

		if (!passwordChangeLimiter.consume(actor.id)) {
			const errors: FieldErrors = {
				currentPassword: 'Too many attempts. Try again in a few minutes.'
			};
			return fail(429, { errors });
		}

		const [account] = await db
			.select({ passwordHash: user.passwordHash })
			.from(user)
			.where(eq(user.id, actor.id));
		if (!account || !(await verifyPassword(account.passwordHash, parsed.data.currentPassword))) {
			const errors: FieldErrors = { currentPassword: 'Incorrect current password.' };
			return fail(400, { errors });
		}

		await db
			.update(user)
			.set({
				passwordHash: await hashPassword(parsed.data.newPassword),
				credentialKind: 'password',
				mustChangePassword: false
			})
			.where(eq(user.id, actor.id));
		// Knowing the current password proves this isn't a guessing attack, so clear the budget.
		passwordChangeLimiter.reset(actor.id);
		// Sign out everywhere (other devices may have used the old, possibly leaked, password) and
		// issue this browser a fresh session token.
		await invalidateUserSessions(actor.id);
		const { token, expiresAt } = await createSession(actor.id, request.headers.get('user-agent'));
		setSessionCookie(cookies, url, token, expiresAt);

		redirect(303, '/?passwordChanged=1');
	}
};
