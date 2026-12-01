import { fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { db } from '#lib/server/db/index.ts';
import { household, user } from '#lib/server/db/schema.ts';
import { hashPassword } from '#lib/server/auth/password.ts';
import { trustDevice } from '#lib/server/auth/device.ts';
import { createSession, invalidateSession, setSessionCookie } from '#lib/server/auth/session.ts';
import { isSetupComplete, markSetupComplete } from '#lib/server/household.ts';
import { fieldErrors, formText, setupSchema } from '#lib/shared/validation.ts';

export const load: PageServerLoad = async () => {
	if (await isSetupComplete()) redirect(303, '/');
	// The list is the server's canonical zones; the page adds the browser's zone if it is an alias
	// missing here (e.g. Asia/Kolkata vs Asia/Calcutta). Any valid IANA name is accepted on submit.
	return { timeZones: ['UTC', ...Intl.supportedValuesOf('timeZone').filter((z) => z !== 'UTC')] };
};

export const actions: Actions = {
	default: async ({ request, cookies, url, locals }) => {
		if (await isSetupComplete()) redirect(303, '/');

		const form = await request.formData();
		const parsed = setupSchema.safeParse(Object.fromEntries(form));
		const values = {
			householdName: formText(form, 'householdName'),
			timeZone: formText(form, 'timeZone'),
			displayName: formText(form, 'displayName'),
			username: formText(form, 'username')
		};
		if (!parsed.success) return fail(400, { values, errors: fieldErrors(parsed.error) });

		const data = parsed.data;
		const passwordHash = await hashPassword(data.password);

		let parentId: string;
		try {
			parentId = await db.transaction(async (tx) => {
				await tx.insert(household).values({ name: data.householdName, timeZone: data.timeZone });
				const [parent] = await tx
					.insert(user)
					.values({
						username: data.username,
						displayName: data.displayName,
						accessLevel: 'admin',
						credentialKind: 'password',
						passwordHash
					})
					.returning({ id: user.id });
				return parent.id;
			});
		} catch (error) {
			// The household primary key is pinned to 1, so a concurrent setup loses here.
			if (await isSetupComplete()) redirect(303, '/');
			throw error;
		}

		markSetupComplete();
		if (locals.session) await invalidateSession(locals.session.id);
		const { token, expiresAt } = await createSession(parentId, request.headers.get('user-agent'));
		setSessionCookie(cookies, url, token, expiresAt);
		await trustDevice(cookies, url, parentId);
		redirect(303, '/');
	}
};
