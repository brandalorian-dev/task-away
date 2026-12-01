import { error, fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { NotFoundError, ValidationError } from '#lib/server/errors.ts';
import { getMember, listPossibleOverseers, updateMemberAccess } from '#lib/server/members.ts';
import { can } from '#lib/server/policy/index.ts';
import { accessSchema, fieldErrors, formText } from '#lib/shared/validation.ts';

const FORBIDDEN = 'Only Admins can manage household members.';

export const load: PageServerLoad = async ({ locals, params }) => {
	const actor = locals.user!;
	if (!can(actor, { action: 'user:manage' })) error(403, FORBIDDEN);
	try {
		const [member, overseers] = await Promise.all([
			getMember(actor, params.id),
			listPossibleOverseers()
		]);
		// Nobody oversees themselves. Links to inactive overseers can't be edited here; say they stay.
		const editable = overseers.filter((o) => o.id !== member.id);
		const keptOverseers = member.overseenBy.filter((o) => !editable.some((e) => e.id === o.id));
		return { member, overseers: editable, keptOverseers };
	} catch (e) {
		if (e instanceof NotFoundError) error(404, 'Member not found');
		throw e;
	}
};

export const actions: Actions = {
	default: async ({ locals, params, request }) => {
		const actor = locals.user!;
		if (!can(actor, { action: 'user:manage' })) error(403, FORBIDDEN);
		const form = await request.formData();
		const raw = {
			accessLevel: formText(form, 'accessLevel'),
			overseerIds: form.getAll('overseerIds').filter((v) => typeof v === 'string')
		};
		const values = raw;
		const parsed = accessSchema.safeParse(raw);
		if (!parsed.success) return fail(400, { values, errors: fieldErrors(parsed.error) });

		let member;
		try {
			member = await getMember(actor, params.id);
			await updateMemberAccess(actor, params.id, parsed.data);
		} catch (e) {
			if (e instanceof NotFoundError) error(404, 'Member not found');
			if (e instanceof ValidationError) return fail(400, { values, errors: e.fields });
			throw e;
		}
		// Someone who just changed their own level may no longer be allowed on the Members page.
		const after =
			member.id === actor.id ? { ...actor, accessLevel: parsed.data.accessLevel } : actor;
		if (!can(after, { action: 'user:manage' })) redirect(303, '/');
		redirect(303, `/members?saved=${member.id}`);
	}
};
