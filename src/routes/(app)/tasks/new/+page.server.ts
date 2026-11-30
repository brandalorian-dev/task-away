import { fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { listActiveCategories } from '#lib/server/categories.ts';
import { serviceFailure } from '#lib/server/http.ts';
import { listAssignableMembers } from '#lib/server/members.ts';
import { can } from '#lib/server/policy/index.ts';
import { readTaskForm, toNewTask } from '#lib/server/tasks/form.ts';
import { createTask } from '#lib/server/tasks/service.ts';

export const load: PageServerLoad = async ({ locals, url }) => {
	const actor = locals.user!;
	const canAssign = can(actor, { action: 'task:view-all' });
	const [categories, members] = await Promise.all([
		listActiveCategories(),
		canAssign ? listAssignableMembers() : Promise.resolve([])
	]);
	// ?for=<id> preselects the assignee (e.g. from a filtered list).
	const preselect = url.searchParams.get('for');
	return {
		canAssign,
		options: { categories, members, statuses: [] },
		defaults: {
			assigneeId: members.some((m) => m.id === preselect) ? preselect! : actor.id
		}
	};
};

export const actions: Actions = {
	default: async ({ locals, request }) => {
		const values = readTaskForm(await request.formData());
		try {
			await createTask(locals.user!, await toNewTask(locals.user!, values));
		} catch (e) {
			const failure = serviceFailure(e);
			return fail(failure.status, { ...failure.data, values });
		}
		redirect(303, '/?created=1');
	}
};
