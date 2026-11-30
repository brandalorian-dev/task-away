import { defineConfig } from 'vitest/config';
import { playwright } from '@vitest/browser-playwright';
import tailwindcss from '@tailwindcss/vite';
import adapter from '@sveltejs/adapter-node';
import { sveltekit } from '@sveltejs/kit/vite';

// SvelteKit resolves `$app/env/private` once, in the main Vitest process, so the database URL must
// be set here (a per-project `env` only reaches the workers). Only integration tests touch the DB;
// tests/integration/global-setup.ts creates and migrates it.
// Keep this file free of imports from tests/: it is excluded from the Docker build context.
if (process.env.VITEST) {
	process.env.DATABASE_URL =
		process.env.INTEGRATION_DATABASE_URL ??
		'postgres://task_away:task_away@localhost:5433/task_away_integration_test';
}

export default defineConfig({
	plugins: [
		tailwindcss(),
		sveltekit({
			compilerOptions: {
				// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},
			adapter: adapter()
		})
	],
	test: {
		expect: { requireAssertions: true },
		projects: [
			{
				extends: './vite.config.ts',
				test: {
					name: 'client',
					browser: {
						enabled: true,
						provider: playwright(),
						instances: [{ browser: 'chromium', headless: true }]
					},
					include: ['src/**/*.svelte.{test,spec}.{js,ts}'],
					exclude: ['src/lib/server/**']
				}
			},

			{
				extends: './vite.config.ts',
				test: {
					name: 'server',
					environment: 'node',
					include: ['src/**/*.{test,spec}.{js,ts}'],
					exclude: ['src/**/*.svelte.{test,spec}.{js,ts}', 'src/**/*.int.spec.ts']
				}
			},

			{
				extends: './vite.config.ts',
				test: {
					name: 'integration',
					environment: 'node',
					include: ['src/**/*.int.spec.ts'],
					globalSetup: ['tests/integration/global-setup.ts'],
					// One shared database: run files one at a time.
					fileParallelism: false
				}
			}
		]
	}
});
