import { defineEnvVars } from '@sveltejs/kit/env';

function positiveInt(name: string, value: string | undefined, fallback: number): number {
	if (value === undefined || value === '') return fallback;
	const n = Number(value);
	if (!Number.isInteger(n) || n < 1 || n > 1_000_000) {
		throw new Error(`${name} must be a whole number from 1 to 1000000`);
	}
	return n;
}

export const variables = defineEnvVars({
	DATABASE_URL: {
		description: 'Postgres connection string, e.g. postgres://task_away:secret@db:5432/task_away',
		// Optional here so `vite build` works without a database; required at runtime (see db/index.ts).
		schema: (value) => value || undefined
	},
	MIGRATIONS_DIR: {
		description: 'Folder containing Drizzle SQL migrations. Defaults to ./drizzle.',
		schema: (value) => value || 'drizzle'
	},
	LOGIN_ATTEMPTS_PER_ADDRESS: {
		description:
			'Sign-in attempts allowed per username and client address every 15 minutes (untrusted browsers). Defaults to 10.',
		schema: (value) => positiveInt('LOGIN_ATTEMPTS_PER_ADDRESS', value, 10)
	},
	LOGIN_ATTEMPTS_PER_USERNAME: {
		description:
			'Sign-in attempts allowed per username every 15 minutes from untrusted browsers, from any address. Defaults to 50.',
		schema: (value) => positiveInt('LOGIN_ATTEMPTS_PER_USERNAME', value, 50)
	},
	LOGIN_ATTEMPTS_PER_DEVICE: {
		description:
			'Sign-in attempts allowed per trusted device (browser that signed in before) every 15 minutes. Defaults to 10.',
		schema: (value) => positiveInt('LOGIN_ATTEMPTS_PER_DEVICE', value, 10)
	},
	SESSION_DAYS: {
		description: 'Number of days a login session stays valid without activity. Defaults to 30.',
		schema: (value) => {
			if (value === undefined || value === '') return 30;
			const days = Number(value);
			if (!Number.isInteger(days) || days < 1 || days > 3650)
				throw new Error('SESSION_DAYS must be a whole number from 1 to 3650');
			return days;
		}
	}
});
