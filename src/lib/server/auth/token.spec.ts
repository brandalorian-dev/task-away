import { describe, expect, it } from 'vitest';
import { DAY_MS, generateSessionToken, sessionIdFromToken, shouldRenew } from './token';

describe('session tokens', () => {
	it('are random and URL-safe', () => {
		const a = generateSessionToken();
		const b = generateSessionToken();
		expect(a).not.toBe(b);
		expect(a).toMatch(/^[A-Za-z0-9_-]{27}$/);
	});

	it('hash deterministically to a hex session id that differs from the token', () => {
		const token = generateSessionToken();
		expect(sessionIdFromToken(token)).toBe(sessionIdFromToken(token));
		expect(sessionIdFromToken(token)).toMatch(/^[0-9a-f]{64}$/);
	});

	it('renew once less than half the lifetime remains', () => {
		const now = 0;
		expect(shouldRenew(new Date(now + 20 * DAY_MS), 30, now)).toBe(false);
		expect(shouldRenew(new Date(now + 14 * DAY_MS), 30, now)).toBe(true);
	});
});
