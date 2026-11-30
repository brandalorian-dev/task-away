import { fail, redirect } from '@sveltejs/kit';
import { z } from 'zod';
import type { Actions, PageServerLoad } from './$types';
import { listReturnHref } from '#lib/components/tasks/list-query.ts';
import { serviceFailure } from '#lib/server/http.ts';
import { listAssignableMembers } from '#lib/server/members.ts';
import { can } from '#lib/server/policy/index.ts';
import { buildListView, pickLocale } from '#lib/server/tasks/list-view.ts';
import { listCategories, listStatuses, listTasks, setTaskDone } from '#lib/server/tasks/service.ts';

const COMPLETED_PAGE_SIZE = 50;

export const load: PageServerLoad = async ({ locals, url, request, parent }) => {
	const actor = locals.user!;
	const { household } = await parent();
	const isParent = can(actor, { action: 'task:view-all' });
	const param = (name: string) => url.searchParams.get(name) || undefined;

	const [categories, statuses, members] = await Promise.all([
		listCategories(),
		listStatuses(),
		isParent ? listAssignableMembers() : Promise.resolve([])
	]);

	const status = param('status');
	const doneStatusSelected = statuses.some((s) => s.id === status && s.kind === 'done');
	const filters = {
		who: isParent ? param('who') : undefined,
		category: param('category'),
		status,
		// A done-kind status filter only makes sense across all completed tasks, not just today's.
		showCompleted: url.searchParams.get('completed') === 'all' || doneStatusSelected,
		doneStatusSelected,
		// Whole pages from 1 upward; each page is one slice of completed tasks.
		page: Math.max(Math.floor(Number(url.searchParams.get('page'))) || 1, 1)
	};

	const list = await listTasks(actor, {
		assigneeId: filters.who,
		categoryId: filters.category,
		statusId: filters.status,
		completed: filters.showCompleted ? 'all' : 'today',
		completedLimit: COMPLETED_PAGE_SIZE,
		completedOffset: (filters.page - 1) * COMPLETED_PAGE_SIZE
	});

	const view = buildListView(list, {
		timeZone: household.timeZone,
		locale: pickLocale(request.headers.get('accept-language')),
		now: new Date(),
		// Parents viewing everyone need to see whose task it is; one person's list doesn't.
		showAssignee: isParent && !filters.who
	});

	return {
		...view,
		hasMoreCompleted: list.hasMoreCompleted,
		isFiltered: Boolean(filters.who || filters.category || filters.status),
		filters,
		options: { categories, statuses, members },
		isParent
	};
};

const toggleSchema = z.object({
	taskId: z.string(),
	version: z.coerce.number().int().positive(),
	done: z.enum(['true', 'false'])
});

export const actions: Actions = {
	/** Quick Done toggle from the list (works without JavaScript). */
	toggle: async ({ request, locals, url }) => {
		const parsed = toggleSchema.safeParse(Object.fromEntries(await request.formData()));
		if (!parsed.success) return fail(400, { message: 'Invalid request.' });
		const { taskId, version, done } = parsed.data;
		try {
			await setTaskDone(locals.user!, taskId, version, done === 'true');
		} catch (e) {
			return serviceFailure(e);
		}
		// Post/redirect/get: back to the same filtered list, so a refresh doesn't resubmit.
		redirect(303, listReturnHref(url.search));
	}
};
