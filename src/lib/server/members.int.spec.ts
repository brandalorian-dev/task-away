import { beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { db } from '#lib/server/db/index.ts';
import { user } from '#lib/server/db/schema.ts';
import { verifyPassword } from '#lib/server/auth/password.ts';
import { ValidationError } from '#lib/server/errors.ts';
import { ForbiddenError } from '#lib/server/policy/index.ts';
import { addMember, listAssignableMembers, listMembers } from '#lib/server/members.ts';
import { createUser, resetData } from '#lib/server/testing/fixtures.ts';

beforeEach(resetData);

const childInput = {
	displayName: 'Sam',
	username: 'sam',
	role: 'child' as const,
	credentialKind: 'pin' as const,
	secret: '123456',
	confirmSecret: '123456'
};

describe('members', () => {
	it('lets a parent add a child who can then sign in with the PIN', async () => {
		const parent = await createUser('parent');
		const added = await addMember(parent, childInput);
		expect(added).toMatchObject({ username: 'sam', role: 'child', credentialKind: 'pin' });

		const [row] = await db.select().from(user).where(eq(user.id, added.id));
		expect(row.passwordHash).not.toContain('123456');
		expect(await verifyPassword(row.passwordHash, '123456')).toBe(true);
	});

	it('rejects a duplicate username with a field error', async () => {
		const parent = await createUser('parent');
		await addMember(parent, childInput);
		await expect(addMember(parent, { ...childInput, displayName: 'Other' })).rejects.toThrow(
			ValidationError
		);
	});

	it('does not let children add or list members', async () => {
		const child = await createUser('child');
		await expect(addMember(child, childInput)).rejects.toThrow(ForbiddenError);
		await expect(listMembers(child)).rejects.toThrow(ForbiddenError);
	});

	it('lists parents first, and only active members as assignable', async () => {
		const parent = await createUser('parent', 'Pat');
		await addMember(parent, childInput);
		const inactive = await createUser('child', 'Gone');
		await db.update(user).set({ isActive: false }).where(eq(user.id, inactive.id));

		expect((await listMembers(parent)).map((m) => m.displayName)).toEqual(['Pat', 'Gone', 'Sam']);
		expect((await listAssignableMembers()).map((m) => m.displayName)).toEqual(['Pat', 'Sam']);
	});
});
