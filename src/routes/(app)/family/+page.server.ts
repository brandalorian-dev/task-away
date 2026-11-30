import { error, fail } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { getHousehold } from '#lib/server/household.ts';
import { addMember, listMembers } from '#lib/server/members.ts';
import { ValidationError } from '#lib/server/errors.ts';
import { can } from '#lib/server/policy/index.ts';
import {
	effectivePinMinLength,
	fieldErrors,
	formText,
	memberSchema
} from '#lib/shared/validation.ts';

export const load: PageServerLoad = async ({ locals }) => {
	const actor = locals.user!;
	if (!can(actor, { action: 'user:manage' })) error(403, 'Only parents can manage the family.');
	const household = await getHousehold();
	return {
		members: await listMembers(actor),
		pinMinLength: effectivePinMinLength(household?.settings.pinMinLength)
	};
};

export const actions: Actions = {
	add: async ({ request, locals }) => {
		const actor = locals.user!;
		if (!can(actor, { action: 'user:manage' })) error(403, 'Only parents can manage the family.');
		const household = await getHousehold();
		const form = await request.formData();
		const values = {
			displayName: formText(form, 'displayName'),
			username: formText(form, 'username'),
			role: formText(form, 'role'),
			credentialKind: formText(form, 'credentialKind')
		};
		const parsed = memberSchema(household?.settings.pinMinLength).safeParse(
			Object.fromEntries(form)
		);
		if (!parsed.success) return fail(400, { values, errors: fieldErrors(parsed.error) });

		try {
			const member = await addMember(actor, parsed.data);
			return { added: member.displayName };
		} catch (e) {
			if (e instanceof ValidationError) return fail(400, { values, errors: e.fields });
			throw e;
		}
	}
};
