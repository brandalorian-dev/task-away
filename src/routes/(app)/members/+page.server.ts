import { error, fail } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { getHousehold } from '#lib/server/household.ts';
import { addMember, listMembers, listPossibleOverseers } from '#lib/server/members.ts';
import { ValidationError } from '#lib/server/errors.ts';
import { can } from '#lib/server/policy/index.ts';
import {
	accessSchema,
	effectivePinMinLength,
	fieldErrors,
	formText,
	memberSchema,
	type FieldErrors
} from '#lib/shared/validation.ts';

const FORBIDDEN = 'Only Admins can manage household members.';

export const load: PageServerLoad = async ({ locals, url }) => {
	const actor = locals.user!;
	if (!can(actor, { action: 'user:manage' })) error(403, FORBIDDEN);
	const [household, members, overseers] = await Promise.all([
		getHousehold(),
		listMembers(actor),
		listPossibleOverseers()
	]);
	return {
		members,
		overseers,
		pinMinLength: effectivePinMinLength(household?.settings.pinMinLength),
		// The banner names a real member looked up by ID, never text from the URL.
		saved: members.find((m) => m.id === url.searchParams.get('saved'))?.displayName
	};
};

export const actions: Actions = {
	add: async ({ request, locals }) => {
		const actor = locals.user!;
		if (!can(actor, { action: 'user:manage' })) error(403, FORBIDDEN);
		const household = await getHousehold();
		const form = await request.formData();
		const overseerIds = form.getAll('overseerIds').filter((v) => typeof v === 'string');
		const values = {
			displayName: formText(form, 'displayName'),
			username: formText(form, 'username'),
			accessLevel: formText(form, 'accessLevel'),
			credentialKind: formText(form, 'credentialKind'),
			overseerIds
		};
		const parsed = memberSchema(household?.settings.pinMinLength).safeParse(
			Object.fromEntries(form)
		);
		if (!parsed.success) return fail(400, { values, errors: fieldErrors(parsed.error) });
		const overseers = accessSchema.shape.overseerIds.safeParse(overseerIds);
		if (!overseers.success) {
			const errors: FieldErrors = { overseerIds: 'Choose fewer overseers.' };
			return fail(400, { values, errors });
		}

		try {
			const member = await addMember(actor, { ...parsed.data, overseerIds: overseers.data });
			return { added: member.displayName };
		} catch (e) {
			if (e instanceof ValidationError) return fail(400, { values, errors: e.fields });
			throw e;
		}
	}
};
