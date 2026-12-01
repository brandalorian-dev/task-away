import { fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { LIST_PARAM, listReturnHref, withBanner } from '#lib/components/tasks/list-query.ts';
import { listActiveCategories } from '#lib/server/categories.ts';
import { serviceFailure } from '#lib/server/http.ts';
import { listAssignableMembers } from '#lib/server/members.ts';
import { can } from '#lib/server/policy/index.ts';
import { readTaskForm, toNewTask } from '#lib/server/tasks/form.ts';
import { createTask } from '#lib/server/tasks/service.ts';

export const load: PageServerLoad = async ({ locals, url }) => {
	const actor = locals.user!;
	const canAssign = can(actor, { action: 'task:view-others' });
	const [categories, members] = await Promise.all([
		listActiveCategories(),
		canAssign ? listAssignableMembers(actor) : Promise.resolve([])
	]);
	// ?for=<id> preselects the assignee (e.g. from a filtered list).
	const preselect = url.searchParams.get('for');
	return {
		canAssign,
		options: { categories, members, statuses: [] },
		listSearch: url.searchParams.get(LIST_PARAM) ?? '',
		defaults: {
			assigneeId: members.some((m) => m.id === preselect) ? preselect! : actor.id
		}
	};
};

export const actions: Actions = {
	default: async ({ locals, request }) => {
		const form = await request.formData();
		const values = readTaskForm(form);
		const listSearch = form.get('listSearch');
		try {
			await createTask(locals.user!, toNewTask(values));
		} catch (e) {
			const failure = serviceFailure(e);
			return fail(failure.status, { ...failure.data, values });
		}
		// Back to the list New task was opened from, filters intact.
		redirect(
			303,
			withBanner(listReturnHref(typeof listSearch === 'string' ? listSearch : ''), 'created')
		);
	}
};
