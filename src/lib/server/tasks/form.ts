/**
 * Reading the task form (create and edit). Only fields present in the submission are used: the
 * edit form omits controls the viewer can't change, and the service ignores missing fields.
 * Nothing is written here: a new category is created by the service, inside the task save.
 */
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

export function toNewTask(values: TaskFormValues): NewTask {
	return {
		name: values.name ?? '',
		description: values.description ?? '',
		assigneeId: values.assigneeId || null,
		categoryId: values.categoryId || null,
		newCategoryName: values.newCategoryName,
		due: { dueDate: values.dueDate ?? '', dueTime: values.dueTime ?? '' }
	};
}

export function toTaskPatch(values: TaskFormValues): TaskPatch {
	const patch: TaskPatch = {};
	if (values.name !== undefined) patch.name = values.name;
	if (values.description !== undefined) patch.description = values.description;
	if (values.statusId !== undefined) patch.statusId = values.statusId;
	if (values.assigneeId !== undefined) patch.assigneeId = values.assigneeId;
	if (values.dueDate !== undefined) {
		patch.due = { dueDate: values.dueDate, dueTime: values.dueTime ?? '' };
	}
	if (values.categoryId !== undefined) patch.categoryId = values.categoryId || null;
	// "New category" wins over the picker; the service creates it in the same transaction.
	if (values.newCategoryName?.trim()) patch.newCategoryName = values.newCategoryName;
	return patch;
}
