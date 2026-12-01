import { error, redirect } from '@sveltejs/kit';
import type { LayoutServerLoad } from './$types';
import { getHousehold } from '#lib/server/household.ts';
import { navItems } from '#lib/server/nav.ts';

export const load: LayoutServerLoad = async ({ locals }) => {
	// hooks.server.ts already guards these routes; this narrows the type for every (app) page.
	if (!locals.user) redirect(303, '/login');
	const household = await getHousehold();
	if (!household) error(500, 'Household not found');
	return {
		// Only what the page shows: the oversight links stay on the server.
		user: { displayName: locals.user.displayName, accessLevel: locals.user.accessLevel },
		household: { name: household.name, timeZone: household.timeZone },
		nav: navItems(locals.user)
	};
};
