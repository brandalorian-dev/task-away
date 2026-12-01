import { error, fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { getHousehold, updateHousehold } from '#lib/server/household.ts';
import { serviceFailure } from '#lib/server/http.ts';
import { can } from '#lib/server/policy/index.ts';
import { formText } from '#lib/shared/validation.ts';

const FORBIDDEN = 'Only Admins can change household settings.';

export const load: PageServerLoad = async ({ locals, url }) => {
	if (!can(locals.user!, { action: 'household:manage' })) error(403, FORBIDDEN);
	const household = await getHousehold();
	if (!household) error(500, 'Household not found');
	const moved = Number(url.searchParams.get('moved'));
	// The household's zone may be an alias the server doesn't list (setup accepts the browser's
	// zone). Always offer it, or the select would fall back to UTC and a rename would move every
	// date-only task to a new zone.
	const zones = Intl.supportedValuesOf('timeZone').filter((z) => z !== 'UTC');
	const timeZones = ['UTC', ...zones];
	if (!timeZones.includes(household.timeZone)) timeZones.unshift(household.timeZone);
	return {
		settings: { name: household.name, timeZone: household.timeZone },
		timeZones,
		saved: url.searchParams.has('saved'),
		moved: Number.isSafeInteger(moved) && moved > 0 ? moved : 0
	};
};

export const actions: Actions = {
	default: async ({ locals, request }) => {
		if (!can(locals.user!, { action: 'household:manage' })) error(403, FORBIDDEN);
		const form = await request.formData();
		const values = { name: formText(form, 'name'), timeZone: formText(form, 'timeZone') };
		let moved;
		try {
			moved = await updateHousehold(locals.user!, values);
		} catch (e) {
			const failure = serviceFailure(e);
			return fail(failure.status, { ...failure.data, values });
		}
		redirect(303, `/settings?saved=1${moved > 0 ? `&moved=${moved}` : ''}`);
	}
};
