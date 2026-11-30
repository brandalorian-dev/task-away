/**
 * Wipes the e2e database so each run starts at the setup wizard.
 * Refuses to run unless the database name ends in "_test".
 */
import postgres from 'postgres';

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is not set');
const dbName = new URL(url).pathname.slice(1);
if (!dbName.endsWith('_test')) {
	throw new Error(`Refusing to reset "${dbName}": e2e database names must end in "_test".`);
}

const sql = postgres(url, { max: 1, onnotice: () => {} });
await sql`drop schema if exists drizzle cascade`;
await sql`drop schema public cascade`;
await sql`create schema public`;
await sql.end();
console.log(`Reset e2e database "${dbName}".`);
