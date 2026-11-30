import { defineConfig } from '@playwright/test';

const PORT = 4173;
export const databaseUrl =
	process.env.E2E_DATABASE_URL ?? 'postgres://task_away:task_away@localhost:5433/task_away_test';

export default defineConfig({
	testDir: 'tests/e2e',
	testMatch: '**/*.e2e.ts',
	// One shared database: run files in name order (01-*, 02-*, …, 99-*) on a single worker.
	workers: 1,
	fullyParallel: false,
	use: { baseURL: `http://localhost:${PORT}` },
	webServer: {
		command: 'node tests/e2e/reset-db.ts && pnpm build && node build',
		port: PORT,
		timeout: 180_000,
		env: {
			DATABASE_URL: databaseUrl,
			PORT: String(PORT),
			ORIGIN: `http://localhost:${PORT}`,
			// Every test browser signs in from 127.0.0.1, so lift the per-address and per-device limits
			// that real households never get near. The per-username cap stays at its default (50):
			// 99-lockout.e2e.ts relies on it.
			LOGIN_ATTEMPTS_PER_ADDRESS: '1000',
			LOGIN_ATTEMPTS_PER_DEVICE: '1000'
		}
	}
});
