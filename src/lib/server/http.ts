import { error, fail, type ActionFailure } from '@sveltejs/kit';
import { ConflictError, NotFoundError, ValidationError } from '#lib/server/errors.ts';
import { ForbiddenError } from '#lib/server/policy/index.ts';
import type { FieldErrors } from '#lib/shared/validation.ts';

export type ServiceFailure = { errors?: FieldErrors; message?: string; conflict?: boolean };

/**
 * Maps service errors to HTTP results for form actions: missing → 404 page, forbidden → 403 page,
 * stale version → 409 with a message, bad input → 400 with field errors. Anything else is a bug
 * and is rethrown (500).
 */
export function serviceFailure(e: unknown): ActionFailure<ServiceFailure> {
	if (e instanceof NotFoundError) error(404, 'Not found');
	if (e instanceof ForbiddenError) error(403, 'You can’t do that.');
	if (e instanceof ConflictError) return fail(409, { message: e.message, conflict: true });
	if (e instanceof ValidationError) {
		// Forms show field errors; pages without that field (e.g. the list's quick toggle) show the
		// message, so a failure is never silent.
		const first = Object.values(e.fields).find(Boolean);
		return fail(400, { errors: e.fields, message: first ?? 'Please check your input.' });
	}
	throw e;
}
