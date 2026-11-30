import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema';
import { building } from '$app/env';
import { DATABASE_URL } from '$app/env/private';

if (!DATABASE_URL && !building) throw new Error('DATABASE_URL is not set');

/**
 * Kept small: a single household never needs many connections (and a Pi has little RAM).
 * postgres.js connects lazily, so the placeholder used during `vite build` is never dialled.
 */
export const client = postgres(DATABASE_URL ?? 'postgres://build-placeholder/none', { max: 10 });

export const db = drizzle(client, { schema });

export type Db = typeof db;
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
