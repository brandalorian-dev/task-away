/**
 * Fixed-window, in-memory rate limiter. Task Away runs as a single process per household,
 * so in-memory state is sufficient; move this to Postgres if the app is ever scaled out.
 *
 * Memory is bounded: expired entries are swept at most once per `sweepIntervalMs`, and when the
 * map reaches `maxKeys` the oldest entries that are not locked out are evicted (Map preserves
 * insertion order). Locked-out keys are never evicted, so flooding the limiter with junk keys
 * cannot reset someone's lockout; if every entry is locked, new keys are refused until some expire.
 */
export class RateLimiter {
	private readonly hits = new Map<string, { count: number; resetAt: number }>();
	private nextSweepAt = 0;

	constructor(
		private readonly limit: number,
		private readonly windowMs: number,
		private readonly maxKeys = 10_000,
		private readonly sweepIntervalMs = 60_000
	) {}

	/** Records an attempt. Returns false when the key has exceeded its limit for this window. */
	consume(key: string, now = Date.now()): boolean {
		this.sweep(now);
		const entry = this.hits.get(key);
		if (!entry || entry.resetAt <= now) {
			this.hits.delete(key);
			if (!this.makeRoom(now)) return false;
			this.hits.set(key, { count: 1, resetAt: now + this.windowMs });
			return true;
		}
		entry.count++;
		return entry.count <= this.limit;
	}

	reset(key: string): void {
		this.hits.delete(key);
	}

	get size(): number {
		return this.hits.size;
	}

	private sweep(now: number): void {
		if (now < this.nextSweepAt) return;
		this.nextSweepAt = now + this.sweepIntervalMs;
		for (const [key, entry] of this.hits) if (entry.resetAt <= now) this.hits.delete(key);
	}

	/** Frees a slot if the map is full. Returns false if every entry is still locked out. */
	private makeRoom(now: number): boolean {
		if (this.hits.size < this.maxKeys) return true;
		// Expired entries first (ignoring the sweep interval), then the oldest unlocked entries.
		for (const [key, entry] of this.hits) if (entry.resetAt <= now) this.hits.delete(key);
		for (const [key, entry] of this.hits) {
			if (this.hits.size < this.maxKeys) break;
			if (entry.count < this.limit) this.hits.delete(key);
		}
		return this.hits.size < this.maxKeys;
	}
}
