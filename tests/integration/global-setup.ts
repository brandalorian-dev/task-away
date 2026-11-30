/**
 * Vitest global setup for the integration project: creates the integration database if needed,
 * wipes it, and applies all migrations. Tests then truncate data tables between cases.
 */
import postgres from 'postgres';
import { runMigrations } from '../../src/lib/server/db/migrate.ts';

export default async function setup(): Promise<void> {
	// Set by vite.config.ts for every Vitest run (from INTEGRATION_DATABASE_URL or the default).
	const url = new URL(process.env.DATABASE_URL!);
	const dbName = url.pathname.slice(1);
	if (!dbName.endsWith('_test')) throw new Error(`Refusing to use "${dbName}": must end in _test`);

	const admin = new URL(url);
	admin.pathname = '/postgres';
	const adminSql = postgres(admin.toString(), { max: 1, onnotice: () => {} });
	const [{ exists }] = await adminSql<{ exists: boolean }[]>`
		select exists(select 1 from pg_database where datname = ${dbName}) as exists`;
	if (!exists) await adminSql.unsafe(`create database "${dbName}"`);
	await adminSql.end();

	const sql = postgres(url.toString(), { max: 1, onnotice: () => {} });
	await sql`drop schema if exists drizzle cascade`;
	await sql`drop schema public cascade`;
	await sql`create schema public`;
	await sql.end();

	await runMigrations(url.toString(), 'drizzle');
}
