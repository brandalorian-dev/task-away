import { z } from 'zod';
import { dueFieldsSchema } from '#lib/server/due-date.ts';
import { ValidationError } from '#lib/server/errors.ts';
import { fieldErrors } from '#lib/shared/validation.ts';

export const taskName = z
	.string()
	.trim()
	.min(1, 'Give the task a name.')
	.max(200, 'At most 200 characters.');
export const taskDescription = z.string().trim().max(5000, 'At most 5,000 characters.');
export const commentBody = z
	.string()
	.trim()
	.min(1, 'Write a comment first.')
	.max(2000, 'At most 2,000 characters.');

const optionalId = z
	.string()
	.trim()
	.transform((v) => (v === '' ? null : v))
	.pipe(z.uuid({ message: 'Invalid selection.' }).nullable());

/** Create-task form. `assigneeId` is optional (children always assign themselves). */
export const newTaskSchema = z
	.object({
		name: taskName,
		description: taskDescription.default(''),
		assigneeId: optionalId.optional(),
		categoryId: optionalId.optional()
	})
	.and(dueFieldsSchema);

const uuid = z.uuid();
/** True for a well-formed UUID; anything else must never reach a uuid column. */
export function isUuid(value: unknown): value is string {
	return uuid.safeParse(value).success;
}

export function parseOrThrow<T extends z.ZodType>(schema: T, value: unknown): z.output<T> {
	const result = schema.safeParse(value);
	if (!result.success) throw new ValidationError(fieldErrors(result.error));
	return result.data;
}
