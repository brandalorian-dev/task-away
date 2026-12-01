import type { Cookies } from '@sveltejs/kit';
import { eq, lt } from 'drizzle-orm';
import { SESSION_DAYS } from '$app/env/private';
import { db } from '#lib/server/db/index.ts';
import { session, user, type Session, type User } from '#lib/server/db/schema.ts';
import { loadOversees } from '#lib/server/members.ts';
import { DAY_MS, generateSessionToken, sessionIdFromToken, shouldRenew } from './token';

export const SESSION_COOKIE = 'ta_session';

export type SessionUser = Pick<
	User,
	'id' | 'username' | 'displayName' | 'accessLevel' | 'mustChangePassword'
> & {
	/** Who this account oversees (M1-D14), loaded per request so link changes apply at once. */
	oversees: ReadonlySet<string>;
};

export async function createSession(userId: string, userAgent: string | null) {
	// Opportunistic cleanup: sessions whose cookies never come back would otherwise linger forever.
	await deleteExpiredSessions();
	const token = generateSessionToken();
	const expiresAt = new Date(Date.now() + SESSION_DAYS * DAY_MS);
	await db.insert(session).values({
		id: sessionIdFromToken(token),
		userId,
		expiresAt,
		userAgent: userAgent?.slice(0, 255) ?? null
	});
	return { token, expiresAt };
}

export async function validateSessionToken(
	token: string
): Promise<{ session: Session; user: SessionUser } | null> {
	const id = sessionIdFromToken(token);
	const [row] = await db
		.select({
			session,
			user: {
				id: user.id,
				username: user.username,
				displayName: user.displayName,
				accessLevel: user.accessLevel,
				mustChangePassword: user.mustChangePassword,
				isActive: user.isActive
			}
		})
		.from(session)
		.innerJoin(user, eq(session.userId, user.id))
		.where(eq(session.id, id));

	if (!row) return null;

	if (row.session.expiresAt.getTime() <= Date.now() || !row.user.isActive) {
		await db.delete(session).where(eq(session.id, id));
		return null;
	}

	if (shouldRenew(row.session.expiresAt, SESSION_DAYS)) {
		row.session.expiresAt = new Date(Date.now() + SESSION_DAYS * DAY_MS);
		await db.update(session).set({ expiresAt: row.session.expiresAt }).where(eq(session.id, id));
	}

	const { id: userId, username, displayName, accessLevel, mustChangePassword } = row.user;
	// Only Members use stored links: Admins oversee everyone, Supervised accounts nobody.
	const oversees = accessLevel === 'member' ? await loadOversees(userId) : new Set<string>();
	return {
		session: row.session,
		user: { id: userId, username, displayName, accessLevel, mustChangePassword, oversees }
	};
}

export async function invalidateSession(sessionId: string): Promise<void> {
	await db.delete(session).where(eq(session.id, sessionId));
}

export async function invalidateUserSessions(userId: string): Promise<void> {
	await db.delete(session).where(eq(session.userId, userId));
}

export async function deleteExpiredSessions(): Promise<void> {
	await db.delete(session).where(lt(session.expiresAt, new Date()));
}

/**
 * `secure` follows the request protocol (derived from ORIGIN behind a proxy). A Secure cookie sent
 * over plain http on a LAN address would be silently dropped by the browser, leaving the user
 * unable to stay signed in. HTTPS is still strongly recommended (and required for the PWA).
 */
export function setSessionCookie(cookies: Cookies, url: URL, token: string, expiresAt: Date): void {
	cookies.set(SESSION_COOKIE, token, {
		path: '/',
		httpOnly: true,
		sameSite: 'lax',
		secure: url.protocol === 'https:',
		expires: expiresAt
	});
}

export function clearSessionCookie(cookies: Cookies): void {
	cookies.delete(SESSION_COOKIE, { path: '/' });
}
