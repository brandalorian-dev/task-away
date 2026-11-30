import { fail } from '@sveltejs/kit';
import { z } from 'zod';
import type { Actions, PageServerLoad } from './$types';
import { serviceFailure } from '#lib/server/http.ts';
import { listAssignableMembers } from '#lib/server/members.ts';
import { can } from '#lib/server/policy/index.ts';
import { buildListView, pickLocale } from '#lib/server/tasks/list-view.ts';
import { listCategories, listStatuses, listTasks, setTaskDone } from '#lib/server/tasks/service.ts';

const COMPLETED_PAGE_SIZE = 50;
const MAX_PAGES = 10;

export const load: PageServerLoad = async ({ locals, url, request, parent }) => {
	const actor = locals.user!;
	const { household } = await parent();
	const isParent = can(actor, { action: 'task:view-all' });
	const param = (name: string) => url.searchParams.get(name) || undefined;

	const filters = {
		who: isParent ? param('who') : undefined,
		category: param('category'),
		status: param('status'),
		showCompleted: url.searchParams.get('completed') === 'all',
		page: Math.min(Math.max(Number(url.searchParams.get('page')) || 1, 1), MAX_PAGES)
	};

	const [list, categories, statuses, members] = await Promise.all([
		listTasks(actor, {
			assigneeId: filters.who,
			categoryId: filters.category,
			statusId: filters.status,
			completed: filters.showCompleted ? 'all' : 'today',
			completedLimit: COMPLETED_PAGE_SIZE * filters.page
		}),
		listCategories(),
		listStatuses(),
		isParent ? listAssignableMembers() : Promise.resolve([])
	]);

	const view = buildListView(list, {
		timeZone: household.timeZone,
		locale: pickLocale(request.headers.get('accept-language')),
		now: new Date(),
		// Parents viewing everyone need to see whose task it is; one person's list doesn't.
		showAssignee: isParent && !filters.who
	});

	return {
		...view,
		hasMoreCompleted: list.hasMoreCompleted && filters.page < MAX_PAGES,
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
	toggle: async ({ request, locals }) => {
		const parsed = toggleSchema.safeParse(Object.fromEntries(await request.formData()));
		if (!parsed.success) return fail(400, { message: 'Invalid request.' });
		const { taskId, version, done } = parsed.data;
		try {
			await setTaskDone(locals.user!, taskId, version, done === 'true');
			return { toggled: taskId };
		} catch (e) {
			return serviceFailure(e);
		}
	}
};
