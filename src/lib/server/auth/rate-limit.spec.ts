import { describe, expect, it } from 'vitest';
import { RateLimiter } from './rate-limit';

describe('RateLimiter', () => {
	it('allows up to the limit within a window, then blocks', () => {
		const limiter = new RateLimiter(3, 1000);
		expect([1, 2, 3, 4].map(() => limiter.consume('k', 0))).toEqual([true, true, true, false]);
	});

	it('resets after the window elapses', () => {
		const limiter = new RateLimiter(1, 1000);
		expect(limiter.consume('k', 0)).toBe(true);
		expect(limiter.consume('k', 999)).toBe(false);
		expect(limiter.consume('k', 1000)).toBe(true);
	});

	it('tracks keys independently and can be reset', () => {
		const limiter = new RateLimiter(1, 1000);
		expect(limiter.consume('a', 0)).toBe(true);
		expect(limiter.consume('b', 0)).toBe(true);
		expect(limiter.consume('a', 1)).toBe(false);
		limiter.reset('a');
		expect(limiter.consume('a', 2)).toBe(true);
	});

	it('bounds memory by evicting the oldest unlocked keys', () => {
		const limiter = new RateLimiter(2, 1000, 3);
		for (const key of ['a', 'b', 'c', 'd']) limiter.consume(key, 0);
		expect(limiter.size).toBe(3);
		// 'a' was evicted, so it starts a fresh window; 'd' is still tracked.
		expect(limiter.consume('a', 1)).toBe(true);
		expect(limiter.consume('d', 1)).toBe(true);
		expect(limiter.consume('d', 1)).toBe(false);
	});

	it('never evicts a locked-out key, even when flooded with junk keys', () => {
		const limiter = new RateLimiter(2, 1000, 3);
		limiter.consume('victim', 0);
		limiter.consume('victim', 0);
		expect(limiter.consume('victim', 0)).toBe(false); // locked out
		for (let i = 0; i < 100; i++) limiter.consume(`junk-${i}`, 1);
		expect(limiter.consume('victim', 2)).toBe(false);
	});

	it('refuses new keys while every entry is locked out, until they expire', () => {
		const limiter = new RateLimiter(1, 1000, 2);
		for (const key of ['a', 'b']) {
			limiter.consume(key, 0);
			limiter.consume(key, 0);
		}
		expect(limiter.consume('c', 1)).toBe(false);
		expect(limiter.consume('c', 1000)).toBe(true);
	});

	it('sweeps expired keys at most once per interval', () => {
		const limiter = new RateLimiter(1, 10, 100, 1000);
		limiter.consume('a', 0); // first call sweeps; next sweep at t=1000
		limiter.consume('b', 5);
		expect(limiter.size).toBe(2);
		limiter.consume('c', 500); // both expired, but not swept yet
		expect(limiter.size).toBe(3);
		limiter.consume('c', 1000);
		expect(limiter.size).toBe(1);
	});
});
