export const INTEGRATION_DATABASE_URL =
	process.env.INTEGRATION_DATABASE_URL ??
	'postgres://task_away:task_away@localhost:5433/task_away_integration_test';
