import { createHash, randomBytes } from 'node:crypto';

/** 160 bits of randomness, URL-safe. */
export function generateSessionToken(): string {
	return randomBytes(20).toString('base64url');
}

/** Session IDs stored in the database are hashes of the token, so a DB leak cannot be replayed. */
export function sessionIdFromToken(token: string): string {
	return createHash('sha256').update(token).digest('hex');
}

export const DAY_MS = 24 * 60 * 60 * 1000;

/** Renew a session once less than half its lifetime remains (sliding expiry). */
export function shouldRenew(expiresAt: Date, sessionDays: number, now = Date.now()): boolean {
	return expiresAt.getTime() - now < (sessionDays * DAY_MS) / 2;
}
