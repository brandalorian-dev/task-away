import { z } from 'zod';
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

const uuid = z.uuid();
/** True for a well-formed UUID; anything else must never reach a uuid column. */
export function isUuid(value: unknown): value is string {
	return uuid.safeParse(value).success;
}

/**
 * Parses or throws a ValidationError. For a single value (not an object), pass the form field it
 * came from so the error lands next to that field.
 */
export function parseOrThrow<T extends z.ZodType>(
	schema: T,
	value: unknown,
	field?: string
): z.output<T> {
	const result = schema.safeParse(value);
	if (result.success) return result.data;
	if (field) throw new ValidationError({ [field]: result.error.issues[0]?.message });
	throw new ValidationError(fieldErrors(result.error));
}
