/**
 * Returns a same-origin path to redirect to after sign-in, or '/' if `target` is missing or could
 * leave the site. Browsers treat '\' like '/', so '/\evil.com' would otherwise become '//evil.com'.
 */
export function safeRedirect(target: string | null, origin: string): string {
	// eslint-disable-next-line no-control-regex
	if (!target || !target.startsWith('/') || /[\\\u0000-\u001f\u007f]/.test(target)) return '/';
	try {
		const url = new URL(target, origin);
		if (url.origin !== origin) return '/';
		return url.pathname + url.search + url.hash;
	} catch {
		return '/';
	}
}
