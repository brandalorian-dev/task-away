import { asc, eq } from 'drizzle-orm';
import { db } from '#lib/server/db/index.ts';
import { user } from '#lib/server/db/schema.ts';
import { hashPassword } from '#lib/server/auth/password.ts';
import { ValidationError } from '#lib/server/errors.ts';
import { assertCan, type Actor } from '#lib/server/policy/index.ts';
import type { MemberInput } from '#lib/shared/validation.ts';

export type Member = {
	id: string;
	username: string;
	displayName: string;
	role: 'parent' | 'child';
	credentialKind: 'password' | 'pin';
	isActive: boolean;
};

const memberColumns = {
	id: user.id,
	username: user.username,
	displayName: user.displayName,
	role: user.role,
	credentialKind: user.credentialKind,
	isActive: user.isActive
};

/** Everyone in the household, parents first, then by name. Parents only. */
export async function listMembers(actor: Actor): Promise<Member[]> {
	assertCan(actor, { action: 'user:manage' });
	return db.select(memberColumns).from(user).orderBy(asc(user.role), asc(user.displayName));
}

/** Active members, for assignee pickers. Any signed-in user may see names (no credentials). */
export async function listAssignableMembers(): Promise<
	Pick<Member, 'id' | 'displayName' | 'role'>[]
> {
	return db
		.select({ id: user.id, displayName: user.displayName, role: user.role })
		.from(user)
		.where(eq(user.isActive, true))
		.orderBy(asc(user.role), asc(user.displayName));
}

export async function addMember(actor: Actor, input: MemberInput): Promise<Member> {
	assertCan(actor, { action: 'user:manage' });
	const passwordHash = await hashPassword(input.secret);
	const [row] = await db
		.insert(user)
		.values({
			username: input.username,
			displayName: input.displayName,
			role: input.role,
			credentialKind: input.credentialKind,
			passwordHash
		})
		.onConflictDoNothing({ target: user.username })
		.returning(memberColumns);
	if (!row) throw new ValidationError({ username: 'That username is already taken.' });
	return row;
}
