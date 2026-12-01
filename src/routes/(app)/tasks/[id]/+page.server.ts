import { error, fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import type { TaskPageData } from '#lib/components/tasks/types.ts';
import {
	LIST_PARAM,
	listReturnHref,
	withBanner,
	withListContext
} from '#lib/components/tasks/list-query.ts';
import { listActiveCategories } from '#lib/server/categories.ts';
import { CommentNotFoundError, NotFoundError } from '#lib/server/errors.ts';
import { serviceFailure } from '#lib/server/http.ts';
import { listAssignableMembers } from '#lib/server/members.ts';
import { buildDetailView } from '#lib/server/tasks/detail-view.ts';
import { readTaskForm, toTaskPatch } from '#lib/server/tasks/form.ts';
import { pickLocale } from '#lib/server/tasks/list-view.ts';
import {
	addComment,
	deleteComment,
	deleteTask,
	editComment,
	getTask,
	listStatuses,
	updateTask
} from '#lib/server/tasks/service.ts';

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
		detail.permissions.editAssignment ? listAssignableMembers(actor) : Promise.resolve([])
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
	return {
		...data,
		saved: url.searchParams.has('saved'),
		listSearch: url.searchParams.get(LIST_PARAM) ?? ''
	};
};

function formString(form: FormData, key: string): string {
	const value = form.get(key);
	return typeof value === 'string' ? value : '';
}

/** Back to this task's comments, keeping the list context (post-redirect-get). */
function commentsHref(taskId: string, form: FormData): string {
	return `${withListContext(`/tasks/${taskId}`, formString(form, 'listSearch'))}#comments`;
}

/** A comment action's failure, tagged so the page shows it by the comments, not the task form. */
function commentFailure(e: unknown, form: FormData) {
	const commentId = formString(form, 'commentId') || undefined;
	const values = { body: formString(form, 'body') };
	if (e instanceof CommentNotFoundError) {
		return fail(404, {
			form: 'comment' as const,
			commentId,
			message: 'That comment was already deleted.'
		});
	}
	const failure = serviceFailure(e);
	return fail(failure.status, { ...failure.data, form: 'comment' as const, commentId, values });
}

export const actions: Actions = {
	update: async ({ params, locals, request }) => {
		const form = await request.formData();
		const values = readTaskForm(form);
		const rawVersion = form.get('version');
		// A missing or blank version must not become 0 and pass as a (stale) version.
		const version =
			typeof rawVersion === 'string' && /^\d{1,15}$/.test(rawVersion) ? Number(rawVersion) : NaN;
		if (!Number.isSafeInteger(version)) return fail(400, { values, message: 'Invalid request.' });
		try {
			await updateTask(locals.user!, params.id, version, toTaskPatch(values));
		} catch (e) {
			const failure = serviceFailure(e);
			return fail(failure.status, { ...failure.data, values });
		}
		redirect(
			303,
			withListContext(`/tasks/${params.id}`, formString(form, 'listSearch'), { saved: '1' })
		);
	},

	delete: async ({ params, locals, request }) => {
		const listSearch = formString(await request.formData(), 'listSearch');
		try {
			await deleteTask(locals.user!, params.id);
		} catch (e) {
			return serviceFailure(e);
		}
		// Back to the list the task was opened from, filters intact (rebuilt, never trusted as a URL).
		redirect(303, withBanner(listReturnHref(listSearch), 'deleted', params.id));
	},

	addComment: async ({ params, locals, request }) => {
		const form = await request.formData();
		try {
			await addComment(locals.user!, params.id, formString(form, 'body'));
		} catch (e) {
			return commentFailure(e, form);
		}
		redirect(303, commentsHref(params.id, form));
	},

	editComment: async ({ params, locals, request }) => {
		const form = await request.formData();
		try {
			await editComment(
				locals.user!,
				params.id,
				formString(form, 'commentId'),
				formString(form, 'body')
			);
		} catch (e) {
			return commentFailure(e, form);
		}
		redirect(303, commentsHref(params.id, form));
	},

	deleteComment: async ({ params, locals, request }) => {
		const form = await request.formData();
		try {
			await deleteComment(locals.user!, params.id, formString(form, 'commentId'));
		} catch (e) {
			return commentFailure(e, form);
		}
		redirect(303, commentsHref(params.id, form));
	}
};
