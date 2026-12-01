import type { FieldErrors } from '#lib/shared/validation.ts';

/** The resource doesn't exist, or the actor isn't allowed to know it exists (D12). */
export class NotFoundError extends Error {
	constructor(what = 'Not found') {
		super(what);
		this.name = 'NotFoundError';
	}
}

/** The comment is gone (deleted meanwhile), though its task may still be visible. */
export class CommentNotFoundError extends NotFoundError {
	constructor() {
		super('Comment not found');
		this.name = 'CommentNotFoundError';
	}
}

/** Someone else changed the record since it was loaded (M1-D3). */
export class ConflictError extends Error {
	constructor() {
		super('This was changed by someone else. Reload to see the latest.');
		this.name = 'ConflictError';
	}
}

/** Input is well-formed but refers to something invalid (e.g. an archived category). */
export class ValidationError extends Error {
	constructor(readonly fields: FieldErrors) {
		super('Validation failed');
		this.name = 'ValidationError';
	}
}
