import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';

/** Arbitrary constant identifying Task Away's migration lock. */
const MIGRATION_LOCK_ID = 7_462_011;

/**
 * Applies pending migrations. A Postgres advisory lock ensures only one process migrates at a time
 * (e.g. if the app is ever scaled to several replicas).
 */
export async function runMigrations(databaseUrl: string, migrationsFolder: string): Promise<void> {
	const sql = postgres(databaseUrl, { max: 1, onnotice: () => {} });
	try {
		await sql`select pg_advisory_lock(${MIGRATION_LOCK_ID})`;
		try {
			await migrate(drizzle(sql), { migrationsFolder });
		} finally {
			await sql`select pg_advisory_unlock(${MIGRATION_LOCK_ID})`;
		}
	} finally {
		await sql.end();
	}
}
