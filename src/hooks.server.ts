import { redirect } from '@sveltejs/kit';
import type { Handle, ServerInit } from '@sveltejs/kit/hooks';
import { building } from '$app/env';
import { DATABASE_URL, MIGRATIONS_DIR } from '$app/env/private';
import { runMigrations } from '#lib/server/db/migrate.ts';
import {
	SESSION_COOKIE,
	clearSessionCookie,
	setSessionCookie,
	validateSessionToken
} from '#lib/server/auth/session.ts';
import { isSetupComplete } from '#lib/server/household.ts';
import { warmUpDummyHash } from '#lib/server/auth/password.ts';

export const init: ServerInit = async () => {
	if (building) return;
	if (!DATABASE_URL) throw new Error('DATABASE_URL is not set');
	await Promise.all([runMigrations(DATABASE_URL, MIGRATIONS_DIR), warmUpDummyHash()]);
};

/** Routes reachable without signing in. */
const PUBLIC_PATHS = ['/login', '/setup', '/healthz'];

/** Routes reachable while a password change is required (after an admin reset). */
const PASSWORD_CHANGE_PATHS = ['/account/password', '/logout'];

function isPublic(pathname: string): boolean {
	return PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

export const handle: Handle = async ({ event, resolve }) => {
	event.locals.user = null;
	event.locals.session = null;

	const token = event.cookies.get(SESSION_COOKIE);
	if (token) {
		const result = await validateSessionToken(token);
		if (result) {
			event.locals.user = result.user;
			event.locals.session = result.session;
			setSessionCookie(event.cookies, event.url, token, result.session.expiresAt);
		} else {
			clearSessionCookie(event.cookies);
		}
	}

	const { pathname } = event.url;

	if (pathname !== '/healthz' && !(await isSetupComplete())) {
		if (pathname !== '/setup') redirect(303, '/setup');
	} else if (!event.locals.user && !isPublic(pathname)) {
		const target = pathname + event.url.search;
		const redirectTo = target === '/' ? '' : `?redirectTo=${encodeURIComponent(target)}`;
		redirect(303, `/login${redirectTo}`);
	} else if (
		event.locals.user?.mustChangePassword &&
		!PASSWORD_CHANGE_PATHS.includes(pathname) &&
		pathname !== '/healthz'
	) {
		redirect(303, '/account/password');
	}

	const response = await resolve(event);
	response.headers.set('X-Content-Type-Options', 'nosniff');
	response.headers.set('Referrer-Policy', 'same-origin');
	response.headers.set('X-Frame-Options', 'DENY');
	return response;
};
