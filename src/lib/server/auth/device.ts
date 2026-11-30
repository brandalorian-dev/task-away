import type { Cookies } from '@sveltejs/kit';
import { and, desc, eq, lt, notInArray } from 'drizzle-orm';
import { db } from '#lib/server/db/index.ts';
import { trustedDevice } from '#lib/server/db/schema.ts';
import { DAY_MS, generateSessionToken, sessionIdFromToken } from './token';

export const DEVICE_COOKIE = 'ta_device';
const DEVICE_DAYS = 365;
const MAX_DEVICES_PER_USER = 20;

/** Returns the trusted-device id if this browser's device cookie belongs to `userId`. */
export async function getTrustedDevice(cookies: Cookies, userId: string): Promise<string | null> {
	const token = cookies.get(DEVICE_COOKIE);
	if (!token) return null;
	const id = sessionIdFromToken(token);
	const [row] = await db
		.update(trustedDevice)
		.set({ lastUsedAt: new Date() })
		.where(and(eq(trustedDevice.id, id), eq(trustedDevice.userId, userId)))
		.returning({ id: trustedDevice.id });
	return row?.id ?? null;
}

/** Marks this browser as trusted for `userId` after a successful sign-in. */
export async function trustDevice(cookies: Cookies, url: URL, userId: string): Promise<void> {
	const token = generateSessionToken();
	await db.insert(trustedDevice).values({ id: sessionIdFromToken(token), userId });
	cookies.set(DEVICE_COOKIE, token, {
		path: '/',
		httpOnly: true,
		sameSite: 'lax',
		secure: url.protocol === 'https:',
		maxAge: DEVICE_DAYS * 24 * 60 * 60
	});

	// Keep the table small: drop stale devices and all but the newest few per user.
	await db
		.delete(trustedDevice)
		.where(lt(trustedDevice.lastUsedAt, new Date(Date.now() - DEVICE_DAYS * DAY_MS)));
	const keep = db
		.select({ id: trustedDevice.id })
		.from(trustedDevice)
		.where(eq(trustedDevice.userId, userId))
		.orderBy(desc(trustedDevice.lastUsedAt))
		.limit(MAX_DEVICES_PER_USER);
	await db
		.delete(trustedDevice)
		.where(and(eq(trustedDevice.userId, userId), notInArray(trustedDevice.id, keep)));
}
