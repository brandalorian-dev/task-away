import { and, asc, eq, inArray } from 'drizzle-orm';
import { db, type Tx } from '#lib/server/db/index.ts';
import { oversight, user, type AccessLevel } from '#lib/server/db/schema.ts';
import { hashPassword } from '#lib/server/auth/password.ts';
import { NotFoundError, ValidationError } from '#lib/server/errors.ts';
import { assertCan, taskScope, type Actor } from '#lib/server/policy/index.ts';
import { isUuid } from '#lib/server/tasks/validation.ts';
import type { MemberInput } from '#lib/shared/validation.ts';

export type Member = {
	id: string;
	username: string;
	displayName: string;
	accessLevel: AccessLevel;
	credentialKind: 'password' | 'pin';
	isActive: boolean;
};

/** A member as the Members page shows it, with who oversees them (M1-D14). */
export type MemberWithOversight = Member & { overseenBy: { id: string; displayName: string }[] };

const memberColumns = {
	id: user.id,
	username: user.username,
	displayName: user.displayName,
	accessLevel: user.accessLevel,
	credentialKind: user.credentialKind,
	isActive: user.isActive
};

/** The accounts `userId` oversees through stored links (Members only; Admins are implicit). */
export async function loadOversees(userId: string): Promise<ReadonlySet<string>> {
	const rows = await db
		.select({ memberId: oversight.memberId })
		.from(oversight)
		.where(eq(oversight.overseerId, userId));
	return new Set(rows.map((r) => r.memberId));
}

/** Everyone in the household, Admins first, then by name, with their overseers. Admins only. */
export async function listMembers(actor: Actor): Promise<MemberWithOversight[]> {
	assertCan(actor, { action: 'user:manage' });
	const [members, links] = await Promise.all([
		db.select(memberColumns).from(user).orderBy(asc(user.accessLevel), asc(user.displayName)),
		db.select().from(oversight)
	]);
	const names = new Map(members.map((m) => [m.id, m.displayName]));
	return members.map((m) => ({
		...m,
		overseenBy: links
			.filter((l) => l.memberId === m.id)
			.map((l) => ({ id: l.overseerId, displayName: names.get(l.overseerId) ?? 'Unknown' }))
			.sort((a, b) => a.displayName.localeCompare(b.displayName))
	}));
}

/** One member with their overseers, for the edit page. Admins only. */
export async function getMember(actor: Actor, memberId: string): Promise<MemberWithOversight> {
	assertCan(actor, { action: 'user:manage' });
	const found = isUuid(memberId) && (await listMembers(actor)).find((m) => m.id === memberId);
	if (!found) throw new NotFoundError('Member not found');
	return found;
}

/**
 * Active accounts the actor may assign tasks to and filter by: their scope (M1-D14), Admins
 * first, then by name. Names only, no credentials.
 */
export async function listAssignableMembers(
	actor: Actor
): Promise<Pick<Member, 'id' | 'displayName' | 'accessLevel'>[]> {
	const scope = taskScope(actor);
	return db
		.select({ id: user.id, displayName: user.displayName, accessLevel: user.accessLevel })
		.from(user)
		.where(and(eq(user.isActive, true), scope.all ? undefined : inArray(user.id, scope.userIds)))
		.orderBy(asc(user.accessLevel), asc(user.displayName));
}

/** Active Member accounts, the only ones that can oversee others through stored links. */
export async function listPossibleOverseers(): Promise<{ id: string; displayName: string }[]> {
	return db
		.select({ id: user.id, displayName: user.displayName })
		.from(user)
		.where(and(eq(user.isActive, true), eq(user.accessLevel, 'member')))
		.orderBy(asc(user.displayName));
}

export type AccessInput = { accessLevel: AccessLevel; overseerIds: string[] };

/**
 * Checks and stores who oversees `memberId`. Only Member and Supervised accounts are overseen
 * through links, and only by other active Members (Admins oversee everyone implicitly).
 *
 * The form lists active Members only, so links to inactive overseers can't be edited there; they
 * are kept rather than silently dropped (unless the person becomes an Admin and needs none).
 */
async function setOverseers(tx: Tx, memberId: string, input: AccessInput): Promise<void> {
	if (input.accessLevel === 'admin') {
		await tx.delete(oversight).where(eq(oversight.memberId, memberId));
		return;
	}
	const activeUsers = tx.select({ id: user.id }).from(user).where(eq(user.isActive, true));
	await tx
		.delete(oversight)
		.where(and(eq(oversight.memberId, memberId), inArray(oversight.overseerId, activeUsers)));

	const ids = [...new Set(input.overseerIds)].filter((id) => id !== memberId);
	if (ids.length === 0) return;
	// Lock the overseers (shared) so a concurrent change to their level waits for this insert,
	// instead of removing their links just before we add one.
	const valid = ids.every(isUuid)
		? await tx
				.select({ id: user.id })
				.from(user)
				.where(and(inArray(user.id, ids), eq(user.isActive, true), eq(user.accessLevel, 'member')))
				.for('share')
		: [];
	if (valid.length !== ids.length) {
		throw new ValidationError({ overseerIds: 'Choose Member accounts only.' });
	}
	await tx
		.insert(oversight)
		.values(ids.map((overseerId) => ({ overseerId, memberId })))
		.onConflictDoNothing();
}

export async function addMember(
	actor: Actor,
	input: MemberInput & { overseerIds?: string[] }
): Promise<Member> {
	assertCan(actor, { action: 'user:manage' });
	const passwordHash = await hashPassword(input.secret);
	return db.transaction(async (tx) => {
		const [row] = await tx
			.insert(user)
			.values({
				username: input.username,
				displayName: input.displayName,
				accessLevel: input.accessLevel,
				credentialKind: input.credentialKind,
				passwordHash
			})
			.onConflictDoNothing({ target: user.username })
			.returning(memberColumns);
		if (!row) throw new ValidationError({ username: 'That username is already taken.' });
		await setOverseers(tx, row.id, {
			accessLevel: input.accessLevel,
			overseerIds: input.overseerIds ?? []
		});
		return row;
	});
}

/**
 * Changes a member's access level and who oversees them (M1-D14). The household always keeps an
 * active Admin. Links that no longer fit the new level are removed: an Admin or Supervised
 * account oversees nobody through links, and an Admin isn't overseen.
 */
export async function updateMemberAccess(
	actor: Actor,
	memberId: string,
	input: AccessInput
): Promise<void> {
	assertCan(actor, { action: 'user:manage' });
	if (!isUuid(memberId)) throw new NotFoundError('Member not found');
	await db.transaction(async (tx) => {
		// Lock the Admin rows first, so two demotions at once can't remove the last Admin.
		const admins = await tx
			.select({ id: user.id })
			.from(user)
			.where(and(eq(user.accessLevel, 'admin'), eq(user.isActive, true)))
			.for('update');
		const [member] = await tx
			.select({
				id: user.id,
				displayName: user.displayName,
				accessLevel: user.accessLevel,
				credentialKind: user.credentialKind,
				isActive: user.isActive
			})
			.from(user)
			.where(eq(user.id, memberId))
			.for('update');
		if (!member) throw new NotFoundError('Member not found');

		const losingAdmin = member.accessLevel === 'admin' && input.accessLevel !== 'admin';
		if (losingAdmin && member.isActive && admins.filter((a) => a.id !== memberId).length === 0) {
			throw new ValidationError({
				accessLevel: 'The household needs at least one Admin. Make someone else an Admin first.'
			});
		}

		// Only Supervised accounts may sign in with a short PIN (M1-D1): an Admin or Member needs a
		// password. Until credential resets arrive (M2), a PIN account stays Supervised.
		if (member.credentialKind === 'pin' && input.accessLevel !== 'supervised') {
			throw new ValidationError({
				accessLevel: `${member.displayName} signs in with a PIN. Admin and Member accounts need a password, which can be set once credential resets arrive.`
			});
		}

		await tx.update(user).set({ accessLevel: input.accessLevel }).where(eq(user.id, memberId));
		await setOverseers(tx, memberId, input);
		if (input.accessLevel !== 'member') {
			await tx.delete(oversight).where(eq(oversight.overseerId, memberId));
		}
	});
}
