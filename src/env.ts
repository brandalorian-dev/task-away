import { defineEnvVars } from '@sveltejs/kit/env';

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
