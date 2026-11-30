import { error, fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import type { TaskPageData } from '#lib/components/tasks/types.ts';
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
	const data: TaskPageData = {
		task: buildDetailView(detail, {
			timeZone: household.timeZone,
			locale: pickLocale(request.headers.get('accept-language')),
			now: new Date()
		}),
		options: { members, categories, statuses }
	};
	return { ...data, saved: url.searchParams.has('saved') };
};

export const actions: Actions = {
	update: async ({ params, locals, request }) => {
		const form = await request.formData();
		const values = readTaskForm(form);
		const version = Number(form.get('version'));
		if (!Number.isSafeInteger(version)) return fail(400, { values, message: 'Invalid request.' });
		try {
			const patch = await toTaskPatch(locals.user!, values);
			await updateTask(locals.user!, params.id, version, patch);
		} catch (e) {
			const failure = serviceFailure(e);
			return fail(failure.status, { ...failure.data, values });
		}
		redirect(303, `/tasks/${params.id}?saved=1`);
	},

	delete: async ({ params, locals }) => {
		try {
			await deleteTask(locals.user!, params.id);
		} catch (e) {
			return serviceFailure(e);
		}
		redirect(303, `/?deleted=${params.id}`);
	}
};
