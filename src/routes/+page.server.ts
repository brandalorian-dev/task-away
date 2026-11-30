import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { getHousehold } from '#lib/server/household.ts';

export const load: PageServerLoad = async () => {
	const household = await getHousehold();
	if (!household) error(500, 'Household not found');
	return { household: { name: household.name, timeZone: household.timeZone } };
};
