import { sql } from 'drizzle-orm';
import {
	bigint,
	boolean,
	check,
	index,
	integer,
	jsonb,
	pgEnum,
	pgTable,
	primaryKey,
	smallint,
	text,
	timestamp,
	uniqueIndex,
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
	pinMinLength: 6 // M1-D11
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

/** M1-D14: what an account can do. Declaration order is also the display order. */
export const accessLevel = pgEnum('access_level', ['admin', 'member', 'supervised']);
export const credentialKind = pgEnum('credential_kind', ['password', 'pin']);

export const user = pgTable(
	'user',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		/** Stored lowercase; unique per install. */
		username: text('username').notNull().unique(),
		displayName: text('display_name').notNull(),
		accessLevel: accessLevel('access_level').notNull(),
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

/**
 * M1-D14: who oversees whom. An overseer (Admin or Member) sees and manages the tasks of the
 * accounts they oversee (Member or Supervised). Admins oversee everyone implicitly, so links
 * involving Admins are never stored; the member service enforces the level rules.
 */
export const oversight = pgTable(
	'oversight',
	{
		overseerId: uuid('overseer_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		memberId: uuid('member_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
	},
	(t) => [
		primaryKey({ columns: [t.overseerId, t.memberId] }),
		index('oversight_member_idx').on(t.memberId),
		check('oversight_not_self', sql`${t.overseerId} <> ${t.memberId}`)
	]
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

// ---------------------------------------------------------------------------------------------
// Tasks (M1)
// ---------------------------------------------------------------------------------------------

/** What a status means to the app, so custom statuses (M4) keep reminders/closing working. */
export const statusKind = pgEnum('status_kind', ['open', 'active', 'done']);

export const status = pgTable(
	'status',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		name: text('name').notNull(),
		kind: statusKind('kind').notNull(),
		sortOrder: integer('sort_order').notNull().default(0),
		/**
		 * The status new tasks start in. The partial unique index below prevents a second default;
		 * keeping exactly one (never zero) is the job of status editing (M4), in a transaction.
		 */
		isDefault: boolean('is_default').notNull().default(false),
		/** Built-in statuses the app relies on (e.g. Awaiting Verification in M2); not deletable. */
		isSystem: boolean('is_system').notNull().default(false),
		isArchived: boolean('is_archived').notNull().default(false),
		...timestamps
	},
	(t) => [
		uniqueIndex('status_single_default')
			.on(t.isDefault)
			.where(sql`${t.isDefault}`),
		check('status_name_length', sql`char_length(${t.name}) between 1 and 40`)
	]
);

export const CATEGORY_COLORS = [
	'slate',
	'red',
	'amber',
	'green',
	'teal',
	'blue',
	'violet',
	'pink'
] as const;
export type CategoryColor = (typeof CATEGORY_COLORS)[number];

export const category = pgTable(
	'category',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		name: text('name').notNull(),
		color: text('color').$type<CategoryColor>().notNull().default('slate'),
		sortOrder: integer('sort_order').notNull().default(0),
		isArchived: boolean('is_archived').notNull().default(false),
		createdBy: uuid('created_by').references(() => user.id, { onDelete: 'set null' }),
		...timestamps
	},
	(t) => [
		uniqueIndex('category_name_unique_active')
			.on(sql`lower(${t.name})`)
			.where(sql`not ${t.isArchived}`),
		check('category_name_length', sql`char_length(${t.name}) between 1 and 40`),
		check(
			'category_color_valid',
			sql.raw(`color in (${CATEGORY_COLORS.map((c) => `'${c}'`).join(', ')})`)
		)
	]
);

export const task = pgTable(
	'task',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		name: text('name').notNull(),
		description: text('description').notNull().default(''),
		statusId: uuid('status_id')
			.notNull()
			.references(() => status.id, { onDelete: 'restrict' }),
		categoryId: uuid('category_id').references(() => category.id, { onDelete: 'set null' }),
		/** The creator. Set once and never changed, even on reassignment (M1-D7). */
		assignerId: uuid('assigner_id')
			.notNull()
			.references(() => user.id, { onDelete: 'restrict' }),
		assigneeId: uuid('assignee_id')
			.notNull()
			.references(() => user.id, { onDelete: 'restrict' }),
		/** UTC instant. Date-only due dates are stored as 23:59 household-local time (D6). */
		dueAt: timestamp('due_at', { withTimezone: true }),
		dueHasTime: boolean('due_has_time').notNull().default(false),
		/** Optimistic concurrency: every update must match and increment this (M1-D3). */
		version: integer('version').notNull().default(1),
		...timestamps,
		closedAt: timestamp('closed_at', { withTimezone: true }),
		/** Soft delete (M1-D2). */
		deletedAt: timestamp('deleted_at', { withTimezone: true })
	},
	(t) => [
		index('task_assignee_idx')
			.on(t.assigneeId)
			.where(sql`${t.deletedAt} is null`),
		index('task_open_due_idx')
			.on(t.dueAt)
			.where(sql`${t.deletedAt} is null and ${t.closedAt} is null`),
		check('task_name_length', sql`char_length(${t.name}) between 1 and 200`),
		check('task_description_length', sql`char_length(${t.description}) <= 5000`),
		// D19: a due time requires a due date.
		check('task_due_time_requires_date', sql`not ${t.dueHasTime} or ${t.dueAt} is not null`)
	]
);

export const comment = pgTable(
	'comment',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		taskId: uuid('task_id')
			.notNull()
			.references(() => task.id, { onDelete: 'cascade' }),
		authorId: uuid('author_id')
			.notNull()
			.references(() => user.id, { onDelete: 'restrict' }),
		body: text('body').notNull(),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
		editedAt: timestamp('edited_at', { withTimezone: true }),
		deletedAt: timestamp('deleted_at', { withTimezone: true })
	},
	(t) => [
		index('comment_task_idx').on(t.taskId, t.createdAt),
		check('comment_body_length', sql`char_length(${t.body}) between 1 and 2000`)
	]
);

export const taskEventType = pgEnum('task_event_type', [
	'task.created',
	'task.updated',
	'task.deleted',
	'task.restored',
	'comment.added',
	'comment.edited',
	'comment.deleted'
]);

/** Append-only activity history. Payloads hold IDs; names are resolved when read. */
export const taskEvent = pgTable(
	'task_event',
	{
		/** Identity column so events order reliably even within the same millisecond. */
		id: bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
		taskId: uuid('task_id')
			.notNull()
			.references(() => task.id, { onDelete: 'cascade' }),
		actorId: uuid('actor_id')
			.notNull()
			.references(() => user.id, { onDelete: 'restrict' }),
		type: taskEventType('type').notNull(),
		payload: jsonb('payload').$type<Record<string, unknown>>().notNull().default({}),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
	},
	(t) => [index('task_event_task_idx').on(t.taskId, t.id)]
);

export type Household = typeof household.$inferSelect;
export type User = typeof user.$inferSelect;
export type Session = typeof session.$inferSelect;
export type AccessLevel = (typeof accessLevel.enumValues)[number];
export type Status = typeof status.$inferSelect;
export type StatusKind = (typeof statusKind.enumValues)[number];
export type Category = typeof category.$inferSelect;
export type Task = typeof task.$inferSelect;
export type Comment = typeof comment.$inferSelect;
export type TaskEvent = typeof taskEvent.$inferSelect;
export type TaskEventType = (typeof taskEventType.enumValues)[number];
