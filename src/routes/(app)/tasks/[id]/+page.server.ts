import { error, fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import type { TaskPageData } from '#lib/components/tasks/types.ts';
import { listReturnHref } from '#lib/components/tasks/list-query.ts';
import { listActiveCategories } from '#lib/server/categories.ts';
import { NotFoundError } from '#lib/server/errors.ts';
import { serviceFailure } from '#lib/server/http.ts';
import { listAssignableMembers } from '#lib/server/members.ts';
import { buildDetailView } from '#lib/server/tasks/detail-view.ts';
import { readTaskForm, toTaskPatch } from '#lib/server/tasks/form.ts';
import { pickLocale } from '#lib/server/tasks/list-view.ts';
import { deleteTask, getTask, listStatuses, updateTask } from '#lib/server/tasks/service.ts';

export const load: PageServerLoad = async ({ params, locals, parent, request, url }) => {
	const actor = locals.user!;
	const { household } = await parent();
	let detail;
	try {
		detail = await getTask(actor, params.id);
	} catch (e) {
		if (e instanceof NotFoundError) error(404, 'Task not found');
		throw e;
	}
	const [categories, statuses, members] = await Promise.all([
		listActiveCategories(),
		listStatuses(),
		detail.permissions.editAssignment ? listAssignableMembers() : Promise.resolve([])
	]);
	const task = buildDetailView(detail, {
		timeZone: household.timeZone,
		locale: pickLocale(request.headers.get('accept-language')),
		now: new Date()
	});
	// The pickers list only active choices. Keep the task's current value as an option even if
	// it was archived or deactivated, or the browser would submit the first option instead and
	// a save would quietly reassign or recategorize the task.
	const memberOptions: TaskPageData['options']['members'] = members;
	if (members.length > 0 && !members.some((m) => m.id === task.assignee.id)) {
		memberOptions.push({
			...task.assignee,
			displayName: `${task.assignee.displayName} (inactive)`
		});
	}
	if (task.category && !categories.some((c) => c.id === task.category!.id)) {
		categories.push({ ...task.category, name: `${task.category.name} (archived)` });
	}
	if (!statuses.some((s) => s.id === task.status.id)) {
		statuses.push({ ...task.status, name: `${task.status.name} (archived)` });
	}
	const data: TaskPageData = { task, options: { members: memberOptions, categories, statuses } };
	return { ...data, saved: url.searchParams.has('saved') };
};

export const actions: Actions = {
	update: async ({ params, locals, request }) => {
		const form = await request.formData();
		const values = readTaskForm(form);
		const version = Number(form.get('version'));
		if (!Number.isSafeInteger(version)) return fail(400, { values, message: 'Invalid request.' });
		try {
			await updateTask(locals.user!, params.id, version, toTaskPatch(values));
		} catch (e) {
			const failure = serviceFailure(e);
			return fail(failure.status, { ...failure.data, values });
		}
		redirect(303, `/tasks/${params.id}?saved=1`);
	},

	delete: async ({ params, locals, request }) => {
		const listSearch = (await request.formData()).get('listSearch');
		try {
			await deleteTask(locals.user!, params.id);
		} catch (e) {
			return serviceFailure(e);
		}
		// Back to the list the drawer was opened from, filters intact (rebuilt, never trusted as a URL).
		const back = listReturnHref(typeof listSearch === 'string' ? listSearch : '');
		redirect(303, `${back}${back.includes('?') ? '&' : '?'}deleted=${params.id}`);
	}
};
