import { z } from 'zod';
import { ACCESS_LEVELS } from '#lib/shared/access.ts';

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

export const householdName = z
	.string()
	.trim()
	.min(1, 'Required.')
	.max(64, 'At most 64 characters.');

export const setupSchema = z
	.object({
		householdName,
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

export const PIN_MAX_LENGTH = 12;
export const DEFAULT_PIN_MIN_LENGTH = 6;

/**
 * The household's minimum PIN length, clamped to 1–PIN_MAX_LENGTH. Settings are stored as JSON,
 * so never trust the raw value (a minimum above the maximum would make every PIN invalid).
 */
export function effectivePinMinLength(value: unknown): number {
	if (typeof value !== 'number' || !Number.isInteger(value)) return DEFAULT_PIN_MIN_LENGTH;
	return Math.min(Math.max(value, 1), PIN_MAX_LENGTH);
}

/**
 * Adding a household member (M1-D1, M1-D14). Admin and Member accounts always use a password;
 * Supervised accounts use a PIN (digits only, `pinMinLength`–12) or a password.
 */
export function memberSchema(pinMinLengthSetting: unknown) {
	const pinMinLength = effectivePinMinLength(pinMinLengthSetting);
	return z
		.object({
			displayName,
			username,
			accessLevel: z.enum(ACCESS_LEVELS, { message: 'Choose an access level.' }),
			credentialKind: z
				.enum(['password', 'pin'], { message: 'Choose PIN or password.' })
				.default('password'),
			secret: z.string().max(PASSWORD_MAX_LENGTH),
			confirmSecret: z.string()
		})
		.transform((v) =>
			v.accessLevel === 'supervised' ? v : { ...v, credentialKind: 'password' as const }
		)
		.superRefine((v, ctx) => {
			if (v.credentialKind === 'pin') {
				if (!new RegExp(`^\\d{${pinMinLength},${PIN_MAX_LENGTH}}$`).test(v.secret)) {
					ctx.addIssue({
						code: 'custom',
						path: ['secret'],
						message: `PINs are ${pinMinLength}–${PIN_MAX_LENGTH} digits.`
					});
				}
			} else if (v.secret.length < PASSWORD_MIN_LENGTH) {
				ctx.addIssue({
					code: 'custom',
					path: ['secret'],
					message: `At least ${PASSWORD_MIN_LENGTH} characters.`
				});
			}
			if (v.secret !== v.confirmSecret) {
				ctx.addIssue({
					code: 'custom',
					path: ['confirmSecret'],
					message: v.credentialKind === 'pin' ? 'PINs do not match.' : 'Passwords do not match.'
				});
			}
		});
}

export type MemberInput = z.infer<ReturnType<typeof memberSchema>>;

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

/** Changing a member's access level and overseers (M1-D14). */
export const accessSchema = z.object({
	accessLevel: z.enum(ACCESS_LEVELS, { message: 'Choose an access level.' }),
	overseerIds: z.array(z.string()).max(100).default([])
});
