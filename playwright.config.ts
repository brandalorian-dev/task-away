import { defineConfig } from '@playwright/test';

const PORT = 4173;
export const databaseUrl =
	process.env.E2E_DATABASE_URL ?? 'postgres://task_away:task_away@localhost:5433/task_away_test';

export default defineConfig({
	testDir: 'tests/e2e',
	testMatch: '**/*.e2e.ts',
	use: { baseURL: `http://localhost:${PORT}` },
	webServer: {
		command: 'node tests/e2e/reset-db.ts && pnpm build && node build',
		port: PORT,
		timeout: 180_000,
		env: {
			DATABASE_URL: databaseUrl,
			PORT: String(PORT),
			ORIGIN: `http://localhost:${PORT}`
		}
	}
});
