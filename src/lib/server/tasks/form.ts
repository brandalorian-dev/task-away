/**
 * Reading the task form (create and edit). Only fields present in the submission are used: the
 * edit form omits controls the viewer can't change, and the service ignores missing fields.
 */
import { createCategory } from '#lib/server/categories.ts';
import { ValidationError } from '#lib/server/errors.ts';
import type { Actor } from '#lib/server/policy/index.ts';
import type { NewTask, TaskPatch } from './service.ts';

export const TASK_FIELDS = [
	'name',
	'description',
	'assigneeId',
	'categoryId',
	'newCategoryName',
	'statusId',
	'dueDate',
	'dueTime'
] as const;
export type TaskFormField = (typeof TASK_FIELDS)[number];
export type TaskFormValues = Partial<Record<TaskFormField, string>>;

export function readTaskForm(form: FormData): TaskFormValues {
	const values: TaskFormValues = {};
	for (const field of TASK_FIELDS) {
		const value = form.get(field);
		if (typeof value === 'string') values[field] = value;
	}
	return values;
}

/**
 * The category to use: a newly created one if "new category" was filled in, otherwise the chosen
 * one. `undefined` means "not submitted" (leave unchanged). Errors land on `newCategoryName`.
 */
async function resolveCategoryId(
	actor: Actor,
	values: TaskFormValues
): Promise<string | null | undefined> {
	const newName = values.newCategoryName?.trim();
	if (newName) {
		try {
			return (await createCategory(actor, { name: newName })).id;
		} catch (e) {
			if (e instanceof ValidationError) {
				throw new ValidationError({ newCategoryName: e.fields.name });
			}
			throw e;
		}
	}
	if (values.categoryId === undefined) return undefined;
	return values.categoryId || null;
}

export async function toNewTask(actor: Actor, values: TaskFormValues): Promise<NewTask> {
	return {
		name: values.name ?? '',
		description: values.description ?? '',
		assigneeId: values.assigneeId || null,
		categoryId: (await resolveCategoryId(actor, values)) ?? null,
		due: { dueDate: values.dueDate ?? '', dueTime: values.dueTime ?? '' }
	};
}

export async function toTaskPatch(actor: Actor, values: TaskFormValues): Promise<TaskPatch> {
	const patch: TaskPatch = {};
	if (values.name !== undefined) patch.name = values.name;
	if (values.description !== undefined) patch.description = values.description;
	if (values.statusId !== undefined) patch.statusId = values.statusId;
	if (values.assigneeId !== undefined) patch.assigneeId = values.assigneeId;
	if (values.dueDate !== undefined) {
		patch.due = { dueDate: values.dueDate, dueTime: values.dueTime ?? '' };
	}
	const categoryId = await resolveCategoryId(actor, values);
	if (categoryId !== undefined) patch.categoryId = categoryId;
	return patch;
}
