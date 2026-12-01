import { error, fail } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import {
	categoryColor,
	createCategory,
	listCategoriesForManagement,
	moveCategory,
	setCategoryArchived,
	updateCategory
} from '#lib/server/categories.ts';
import { CATEGORY_COLORS } from '#lib/server/db/schema.ts';
import { serviceFailure } from '#lib/server/http.ts';
import { can } from '#lib/server/policy/index.ts';
import { parseOrThrow } from '#lib/server/tasks/validation.ts';
import { formText } from '#lib/shared/validation.ts';

const FORBIDDEN = 'Only Admins can manage categories.';

export const load: PageServerLoad = async ({ locals }) => {
	const actor = locals.user!;
	if (!can(actor, { action: 'category:manage' })) error(403, FORBIDDEN);
	return { categories: await listCategoriesForManagement(actor), colors: CATEGORY_COLORS };
};

/**
 * Every action answers with the category it was for (`id`, or 'new' for the add form), so the
 * page shows errors next to the right row. Without JavaScript the page re-renders the same way.
 */
async function run(
	id: string,
	values: Record<string, string>,
	write: () => Promise<unknown>,
	done: string
) {
	try {
		await write();
		return { id, done };
	} catch (e) {
		const failure = serviceFailure(e);
		return fail(failure.status, { ...failure.data, id, values });
	}
}

function guard(locals: App.Locals) {
	const actor = locals.user!;
	if (!can(actor, { action: 'category:manage' })) error(403, FORBIDDEN);
	return actor;
}

export const actions: Actions = {
	add: async ({ request, locals }) => {
		const actor = guard(locals);
		const form = await request.formData();
		const values = { name: formText(form, 'name'), color: formText(form, 'color') };
		// '' means "pick a color for me"; anything else must be a palette color.
		return run(
			'new',
			values,
			async () => {
				const color =
					values.color === '' ? undefined : parseOrThrow(categoryColor, values.color, 'color');
				await createCategory(actor, { name: values.name, color });
			},
			`Added ${values.name.trim()}.`
		);
	},

	update: async ({ request, locals }) => {
		const actor = guard(locals);
		const form = await request.formData();
		const id = formText(form, 'id');
		const values = { name: formText(form, 'name'), color: formText(form, 'color') };
		return run(id, values, () => updateCategory(actor, id, values), 'Saved.');
	},

	archive: async ({ request, locals }) => {
		const actor = guard(locals);
		const id = formText(await request.formData(), 'id');
		return run(id, {}, () => setCategoryArchived(actor, id, true), 'Archived.');
	},

	restore: async ({ request, locals }) => {
		const actor = guard(locals);
		const id = formText(await request.formData(), 'id');
		return run(id, {}, () => setCategoryArchived(actor, id, false), 'Restored.');
	},

	move: async ({ request, locals }) => {
		const actor = guard(locals);
		const form = await request.formData();
		const id = formText(form, 'id');
		const direction = formText(form, 'direction') === 'up' ? 'up' : 'down';
		return run(id, {}, () => moveCategory(actor, id, direction), 'Moved.');
	}
};
