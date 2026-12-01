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

/**
 * Pages opened from the list (a task, New task) carry the list's query in a `list` parameter
 * and a hidden `listSearch` form field, so saving, deleting or going back returns to the same
 * filtered list. It is only ever rebuilt into a list URL, never followed as a URL.
 */
export const LIST_PARAM = 'list';

/** `path` with the list's filters attached (and any extra parameters, e.g. `for`). */
export function withListContext(
	path: string,
	search: string,
	extra: Record<string, string | undefined> = {}
): string {
	const params = new URLSearchParams();
	for (const [key, value] of Object.entries(extra)) if (value) params.set(key, value);
	const list = listParams(search);
	list.delete('page');
	const query = list.toString();
	if (query) params.set(LIST_PARAM, query);
	const all = params.toString();
	return all ? `${path}?${all}` : path;
}

/** Adds a one-off banner flag (e.g. `created`) to a list URL from `listReturnHref`. */
export function withBanner(href: string, key: string, value = '1'): string {
	return `${href}${href.includes('?') ? '&' : '?'}${key}=${encodeURIComponent(value)}`;
}
