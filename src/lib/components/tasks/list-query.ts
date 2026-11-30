/**
 * Builds list-page URLs from the current query string. Filters live in the URL so every view is
 * linkable and works without JavaScript.
 */
/** Banner flags set by redirects; they describe one event, not the view. */
const ONE_OFF = new Set(['passwordChanged', 'created', 'deleted', 'restored']);

/** The list's own query parameters: no form-action keys ('/toggle') or one-off banners. */
function listParams(search: string): URLSearchParams {
	const params = new URLSearchParams(search);
	for (const key of [...params.keys()]) {
		if (key.startsWith('/') || ONE_OFF.has(key)) params.delete(key);
	}
	return params;
}

/** The list URL to return to after a form action, keeping filters and paging. */
export function listReturnHref(search: string): string {
	const query = listParams(search).toString();
	return query ? `/?${query}` : '/';
}

/** A form action URL that keeps the current filters (SvelteKit uses the first '/' key). */
export function listActionHref(search: string, action: string): string {
	const query = listParams(search).toString();
	return `?${query ? `${query}&` : ''}/${action}`;
}

export function listHref(search: string, changes: Record<string, string | undefined>): string {
	const params = listParams(search);
	params.delete('page');
	for (const [key, value] of Object.entries(changes)) {
		if (value === undefined) params.delete(key);
		else params.set(key, value);
	}
	const query = params.toString();
	return query ? `/?${query}` : '/';
}
