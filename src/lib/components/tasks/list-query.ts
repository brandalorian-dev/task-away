/**
 * Builds list-page URLs from the current query string. Filters live in the URL so every view is
 * linkable and works without JavaScript.
 */
export function listHref(search: string, changes: Record<string, string | undefined>): string {
	const params = new URLSearchParams(search);
	params.delete('passwordChanged');
	params.delete('page');
	for (const [key, value] of Object.entries(changes)) {
		if (value === undefined) params.delete(key);
		else params.set(key, value);
	}
	const query = params.toString();
	return query ? `/?${query}` : '/';
}
