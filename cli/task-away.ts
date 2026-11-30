#!/usr/bin/env node
/**
 * Task Away admin CLI. Runs directly under Node's built-in TypeScript support.
 *
 *   docker compose exec app task-away reset-password <username>
 *
 * Keep this file free of imports from src/ — only src/ is compiled into the app bundle.
 */
import { hash } from '@node-rs/argon2';
import { randomInt } from 'node:crypto';
import postgres from 'postgres';

const USAGE = `Usage: task-away <command>

Commands:
  reset-password <username>   Set a new temporary password and sign the user out everywhere.
  help                        Show this message.`;

/** Unambiguous characters (no 0/O, 1/l/I). */
const ALPHABET = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function temporaryPassword(length = 14): string {
	let out = '';
	for (let i = 0; i < length; i++) out += ALPHABET[randomInt(ALPHABET.length)];
	return out;
}

async function resetPassword(username: string | undefined): Promise<number> {
	if (!username) {
		console.error('Missing <username>.\n\n' + USAGE);
		return 2;
	}
	const databaseUrl = process.env.DATABASE_URL;
	if (!databaseUrl) {
		console.error('DATABASE_URL is not set.');
		return 1;
	}

	const sql = postgres(databaseUrl, { max: 1, onnotice: () => {} });
	try {
		const password = temporaryPassword();
		// Same parameters as src/lib/server/auth/password.ts (verification reads them from the hash).
		const passwordHash = await hash(password, {
			memoryCost: 19_456,
			timeCost: 2,
			parallelism: 1,
			outputLen: 32
		});

		const rows = await sql.begin(async (tx) => {
			const updated = await tx<{ id: string }[]>`
				update "user"
				set password_hash = ${passwordHash}, credential_kind = 'password',
					must_change_password = true, updated_at = now()
				where username = ${username.trim().toLowerCase()}
				returning id`;
			if (updated.length) await tx`delete from session where user_id = ${updated[0].id}`;
			return updated;
		});

		if (!rows.length) {
			console.error(`No user named "${username}".`);
			return 1;
		}
		console.log(`Temporary password for ${username}: ${password}`);
		console.log(
			'They have been signed out everywhere and must choose a new password at next sign-in.'
		);
		return 0;
	} finally {
		await sql.end();
	}
}

async function main(argv: string[]): Promise<number> {
	const [command, ...args] = argv;
	switch (command) {
		case 'reset-password':
			return resetPassword(args[0]);
		case undefined:
		case 'help':
		case '--help':
		case '-h':
			console.log(USAGE);
			return command === undefined ? 2 : 0;
		default:
			console.error(`Unknown command "${command}".\n\n${USAGE}`);
			return 2;
	}
}

process.exitCode = await main(process.argv.slice(2));
