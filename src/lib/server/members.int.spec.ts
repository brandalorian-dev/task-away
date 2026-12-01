import { beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { db } from '#lib/server/db/index.ts';
import { oversight, user } from '#lib/server/db/schema.ts';
import { verifyPassword } from '#lib/server/auth/password.ts';
import { ValidationError } from '#lib/server/errors.ts';
import { ForbiddenError } from '#lib/server/policy/index.ts';
import {
	addMember,
	getMember,
	listAssignableMembers,
	listMembers,
	loadOversees,
	updateMemberAccess
} from '#lib/server/members.ts';
import { actorFor, createUser, oversee, resetData } from '#lib/server/testing/fixtures.ts';

beforeEach(resetData);

const supervisedInput = {
	displayName: 'Sam',
	username: 'sam',
	accessLevel: 'supervised' as const,
	credentialKind: 'pin' as const,
	secret: '123456',
	confirmSecret: '123456'
};

describe('members', () => {
	it('lets an Admin add a Supervised member who can then sign in with the PIN', async () => {
		const admin = await createUser('admin');
		const added = await addMember(admin, supervisedInput);
		expect(added).toMatchObject({
			username: 'sam',
			accessLevel: 'supervised',
			credentialKind: 'pin'
		});

		const [row] = await db.select().from(user).where(eq(user.id, added.id));
		expect(row.passwordHash).not.toContain('123456');
		expect(await verifyPassword(row.passwordHash, '123456')).toBe(true);
	});

	it('rejects a duplicate username with a field error', async () => {
		const admin = await createUser('admin');
		await addMember(admin, supervisedInput);
		await expect(addMember(admin, { ...supervisedInput, displayName: 'Other' })).rejects.toThrow(
			ValidationError
		);
	});

	it('does not let Members or Supervised accounts add or list members', async () => {
		for (const level of ['member', 'supervised'] as const) {
			const actor = await createUser(level);
			await expect(addMember(actor, supervisedInput)).rejects.toThrow(ForbiddenError);
			await expect(listMembers(actor)).rejects.toThrow(ForbiddenError);
		}
	});

	it('lists Admins first, with overseers, and only active members as assignable', async () => {
		const admin = await createUser('admin', 'Pat');
		const jo = await createUser('member', 'Jo');
		const sam = await addMember(admin, { ...supervisedInput, overseerIds: [jo.id] });
		const inactive = await createUser('supervised', 'Gone');
		await db.update(user).set({ isActive: false }).where(eq(user.id, inactive.id));

		const members = await listMembers(admin);
		expect(members.map((m) => m.displayName)).toEqual(['Pat', 'Jo', 'Gone', 'Sam']);
		expect(members.find((m) => m.id === sam.id)?.overseenBy).toEqual([
			{ id: jo.id, displayName: 'Jo' }
		]);
		expect((await listAssignableMembers(admin)).map((m) => m.displayName)).toEqual([
			'Pat',
			'Jo',
			'Sam'
		]);
	});
});

describe('oversight (M1-D14)', () => {
	it('limits assignable members to the actor’s scope', async () => {
		await createUser('admin', 'Pat');
		const jo = await createUser('member', 'Jo');
		const sam = await createUser('supervised', 'Sam');
		await createUser('supervised', 'Riley');
		await oversee(jo, sam);

		const names = async (u: Parameters<typeof actorFor>[0]) =>
			(await listAssignableMembers(await actorFor(u))).map((m) => m.displayName);
		expect(await names(jo)).toEqual(['Jo', 'Sam']);
		expect(await names(sam)).toEqual(['Sam']);
	});

	it('only lets active Members oversee, and never the person themselves', async () => {
		const admin = await createUser('admin');
		const otherAdmin = await createUser('admin');
		const supervised = await createUser('supervised');
		const sam = await createUser('supervised', 'Sam');
		for (const bad of [otherAdmin.id, supervised.id, 'not-a-uuid']) {
			await expect(
				updateMemberAccess(admin, sam.id, { accessLevel: 'supervised', overseerIds: [bad] })
			).rejects.toMatchObject({ fields: { overseerIds: 'Choose Member accounts only.' } });
		}
		const jo = await createUser('member', 'Jo');
		await updateMemberAccess(admin, jo.id, { accessLevel: 'member', overseerIds: [jo.id] });
		expect(await loadOversees(jo.id)).toEqual(new Set());
	});

	it('replaces links on edit and drops links that no longer fit the level', async () => {
		const admin = await createUser('admin');
		const jo = await createUser('member', 'Jo');
		const kim = await createUser('member', 'Kim');
		const sam = await createUser('supervised', 'Sam');
		await oversee(jo, sam);
		await oversee(kim, jo);

		await updateMemberAccess(admin, sam.id, { accessLevel: 'supervised', overseerIds: [kim.id] });
		expect((await getMember(admin, sam.id)).overseenBy.map((o) => o.displayName)).toEqual(['Kim']);

		// Jo becomes Supervised: they stop overseeing anyone, but Kim still oversees them.
		await oversee(jo, sam);
		await updateMemberAccess(admin, jo.id, { accessLevel: 'supervised', overseerIds: [kim.id] });
		expect(await loadOversees(jo.id)).toEqual(new Set());
		expect(await loadOversees(kim.id)).toEqual(new Set([sam.id, jo.id]));

		// Jo becomes an Admin: nobody needs to oversee them.
		await updateMemberAccess(admin, jo.id, { accessLevel: 'admin', overseerIds: [kim.id] });
		const links = await db.select().from(oversight).where(eq(oversight.memberId, jo.id));
		expect(links).toEqual([]);
	});

	it('keeps links to inactive overseers, which the form cannot show (review fix)', async () => {
		const admin = await createUser('admin');
		const jo = await createUser('member', 'Jo');
		const kim = await createUser('member', 'Kim');
		const sam = await createUser('supervised', 'Sam');
		await oversee(jo, sam);
		await oversee(kim, sam);
		await db.update(user).set({ isActive: false }).where(eq(user.id, kim.id));

		// The form only offers Jo; saving without Kim must not drop Kim's link.
		await updateMemberAccess(admin, sam.id, { accessLevel: 'member', overseerIds: [] });
		expect((await getMember(admin, sam.id)).overseenBy.map((o) => o.displayName)).toEqual(['Kim']);

		// Becoming an Admin removes every link: nobody needs to oversee an Admin.
		await updateMemberAccess(admin, sam.id, { accessLevel: 'admin', overseerIds: [] });
		expect((await getMember(admin, sam.id)).overseenBy).toEqual([]);
	});

	it('keeps PIN accounts Supervised until they have a password (review fix)', async () => {
		const admin = await createUser('admin');
		const sam = await addMember(admin, supervisedInput);
		for (const accessLevel of ['admin', 'member'] as const) {
			await expect(
				updateMemberAccess(admin, sam.id, { accessLevel, overseerIds: [] })
			).rejects.toSatisfy(
				(e: ValidationError) => e.fields.accessLevel?.includes('signs in with a PIN') ?? false
			);
		}
		await updateMemberAccess(admin, sam.id, { accessLevel: 'supervised', overseerIds: [] });
		expect((await getMember(admin, sam.id)).accessLevel).toBe('supervised');
	});

	it('always keeps at least one active Admin', async () => {
		const admin = await createUser('admin');
		await expect(
			updateMemberAccess(admin, admin.id, { accessLevel: 'member', overseerIds: [] })
		).rejects.toMatchObject({
			fields: {
				accessLevel: 'The household needs at least one Admin. Make someone else an Admin first.'
			}
		});
		const second = await createUser('admin');
		await updateMemberAccess(admin, admin.id, { accessLevel: 'member', overseerIds: [] });
		// Now `second` is the last Admin.
		await expect(
			updateMemberAccess(second, second.id, { accessLevel: 'supervised', overseerIds: [] })
		).rejects.toThrow(ValidationError);
	});

	it('does not let a demoted Admin keep managing members', async () => {
		const admin = await createUser('admin');
		const other = await createUser('admin');
		await updateMemberAccess(admin, other.id, { accessLevel: 'member', overseerIds: [] });
		const demoted = await actorFor({ ...other, accessLevel: 'member' });
		await expect(listMembers(demoted)).rejects.toThrow(ForbiddenError);
	});
});
