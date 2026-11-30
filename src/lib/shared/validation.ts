import { z } from 'zod';

export const USERNAME_PATTERN = /^[a-z0-9._-]{3,32}$/;
export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 256;

export function isValidTimeZone(timeZone: string): boolean {
	try {
		new Intl.DateTimeFormat('en-US', { timeZone });
		return true;
	} catch {
		return false;
	}
}

export const username = z
	.string()
	.trim()
	.toLowerCase()
	.regex(USERNAME_PATTERN, '3–32 characters: letters, numbers, dot, dash, or underscore.');

export const displayName = z.string().trim().min(1, 'Required.').max(64, 'At most 64 characters.');

export const password = z
	.string()
	.min(PASSWORD_MIN_LENGTH, `At least ${PASSWORD_MIN_LENGTH} characters.`)
	.max(PASSWORD_MAX_LENGTH, `At most ${PASSWORD_MAX_LENGTH} characters.`);

export const timeZone = z.string().refine(isValidTimeZone, 'Choose a valid time zone.');

export const setupSchema = z
	.object({
		householdName: z.string().trim().min(1, 'Required.').max(64, 'At most 64 characters.'),
		timeZone,
		displayName,
		username,
		password,
		confirmPassword: z.string()
	})
	.refine((v) => v.password === v.confirmPassword, {
		path: ['confirmPassword'],
		message: 'Passwords do not match.'
	});

export const changePasswordSchema = z
	.object({
		currentPassword: z.string().min(1, 'Required.').max(PASSWORD_MAX_LENGTH),
		newPassword: password,
		confirmPassword: z.string()
	})
	.refine((v) => v.newPassword === v.confirmPassword, {
		path: ['confirmPassword'],
		message: 'Passwords do not match.'
	})
	.refine((v) => v.newPassword !== v.currentPassword, {
		path: ['newPassword'],
		message: 'Choose a password different from your current one.'
	});

export const loginSchema = z.object({
	username: z.string().trim().toLowerCase().min(1, 'Required.').max(32),
	password: z.string().min(1, 'Required.').max(PASSWORD_MAX_LENGTH)
});

/** Reads a text field from submitted form data (files and missing fields become ''). */
export function formText(form: FormData, key: string): string {
	const value = form.get(key);
	return typeof value === 'string' ? value : '';
}

export type FieldErrors = Partial<Record<string, string>>;

/** Flattens zod issues to one message per top-level field, for form display. */
export function fieldErrors(error: z.ZodError): FieldErrors {
	const out: FieldErrors = {};
	for (const issue of error.issues) {
		const key = String(issue.path[0] ?? 'form');
		out[key] ??= issue.message;
	}
	return out;
}
