import { sql } from 'drizzle-orm';
import {
	boolean,
	check,
	index,
	jsonb,
	pgEnum,
	pgTable,
	smallint,
	text,
	timestamp,
	uuid
} from 'drizzle-orm/pg-core';

const timestamps = {
	createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
	updatedAt: timestamp('updated_at', { withTimezone: true })
		.notNull()
		.defaultNow()
		.$onUpdate(() => new Date())
};

export type HouseholdSettings = {
	/** Minimum length for child PINs. */
	pinMinLength: number;
};

export const defaultHouseholdSettings: HouseholdSettings = {
	pinMinLength: 4
};

/** One household per install: the primary key is pinned to 1. */
export const household = pgTable(
	'household',
	{
		id: smallint('id').primaryKey().default(1),
		name: text('name').notNull(),
		/** IANA time zone, e.g. America/Chicago. */
		timeZone: text('time_zone').notNull(),
		settings: jsonb('settings')
			.$type<HouseholdSettings>()
			.notNull()
			.default(defaultHouseholdSettings),
		...timestamps
	},
	(t) => [check('household_singleton', sql`${t.id} = 1`)]
);

export const userRole = pgEnum('user_role', ['parent', 'child']);
export const credentialKind = pgEnum('credential_kind', ['password', 'pin']);

export const user = pgTable(
	'user',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		/** Stored lowercase; unique per install. */
		username: text('username').notNull().unique(),
		displayName: text('display_name').notNull(),
		role: userRole('role').notNull(),
		credentialKind: credentialKind('credential_kind').notNull().default('password'),
		passwordHash: text('password_hash').notNull(),
		/** Set after an admin reset; the user must choose a new password before using the app. */
		mustChangePassword: boolean('must_change_password').notNull().default(false),
		email: text('email'),
		isActive: boolean('is_active').notNull().default(true),
		...timestamps
	},
	(t) => [check('user_username_format', sql`${t.username} ~ '^[a-z0-9._-]{3,32}$'`)]
);

export const session = pgTable(
	'session',
	{
		/** SHA-256 hex of the session token; the raw token only lives in the cookie. */
		id: text('id').primaryKey(),
		userId: uuid('user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
		userAgent: text('user_agent'),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
	},
	(t) => [index('session_user_id_idx').on(t.userId)]
);

/**
 * Browsers that have signed in successfully. Used only for rate limiting (OWASP "device cookies"):
 * sign-ins from a trusted device are not affected by lockouts others cause for the same username.
 */
export const trustedDevice = pgTable(
	'trusted_device',
	{
		/** SHA-256 hex of the device token in the `ta_device` cookie. */
		id: text('id').primaryKey(),
		userId: uuid('user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
		lastUsedAt: timestamp('last_used_at', { withTimezone: true }).notNull().defaultNow()
	},
	(t) => [index('trusted_device_user_id_idx').on(t.userId)]
);

export type Household = typeof household.$inferSelect;
export type User = typeof user.$inferSelect;
export type Session = typeof session.$inferSelect;
export type UserRole = (typeof userRole.enumValues)[number];
