import { beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { db } from '#lib/server/db/index.ts';
import { household, task } from '#lib/server/db/schema.ts';
import { toDueFields } from '#lib/server/due-date.ts';
import { ValidationError } from '#lib/server/errors.ts';
import { getHousehold, updateHousehold } from '#lib/server/household.ts';
import { ForbiddenError } from '#lib/server/policy/index.ts';
import { buildDetailView } from '#lib/server/tasks/detail-view.ts';
import { createTask, deleteTask, getTask, updateTask } from '#lib/server/tasks/service.ts';
import { createHousehold, createUser, resetData } from '#lib/server/testing/fixtures.ts';

beforeEach(resetData);

async function due(id: string, timeZone: string) {
	const [row] = await db.select().from(task).where(eq(task.id, id));
	return { ...toDueFields(row, timeZone), version: row.version };
}

describe('household settings (M1-D4)', () => {
	it('is for Admins only and validates its fields', async () => {
		await createHousehold('America/Chicago');
		const admin = await createUser('admin');
		for (const level of ['member', 'supervised'] as const) {
			await expect(
				updateHousehold(await createUser(level), { name: 'X', timeZone: 'UTC' })
			).rejects.toThrow(ForbiddenError);
		}
		await expect(updateHousehold(admin, { name: ' ', timeZone: 'UTC' })).rejects.toMatchObject({
			fields: { name: 'Required.' }
		});
		await expect(
			updateHousehold(admin, { name: 'Home', timeZone: 'Mars/Olympus' })
		).rejects.toThrow(ValidationError);
	});

	it('renames without touching tasks when the time zone stays', async () => {
		await createHousehold('America/Chicago');
		const admin = await createUser('admin');
		const t = await createTask(admin, { name: 'x', due: { dueDate: '2026-12-05', dueTime: '' } });
		expect(await updateHousehold(admin, { name: 'New name', timeZone: 'America/Chicago' })).toBe(0);
		expect((await getHousehold())?.name).toBe('New name');
		expect((await due(t.id, 'America/Chicago')).version).toBe(t.version);
	});

	it('keeps date-only tasks on their date and timed tasks at their instant (D16)', async () => {
		await createHousehold('America/Chicago');
		const admin = await createUser('admin');
		const dateOnly = await createTask(admin, {
			name: 'Date only',
			due: { dueDate: '2026-12-05', dueTime: '' }
		});
		const timed = await createTask(admin, {
			name: 'Timed',
			due: { dueDate: '2026-12-05', dueTime: '17:30' }
		});
		const deleted = await createTask(admin, {
			name: 'Deleted',
			due: { dueDate: '2026-12-06', dueTime: '' }
		});
		await deleteTask(admin, deleted.id);
		await createTask(admin, { name: 'No date' });

		const moved = await updateHousehold(admin, { name: 'Home', timeZone: 'Pacific/Auckland' });
		expect(moved).toBe(2);
		const [row] = await db.select().from(household);
		expect(row.timeZone).toBe('Pacific/Auckland');

		// Same local date and end of day in the new zone; versions bump so stale forms conflict.
		const d = await due(dateOnly.id, 'Pacific/Auckland');
		expect(d).toMatchObject({ dueDate: '2026-12-05', dueTime: '' });
		expect(d.version).toBe(dateOnly.version + 1);
		expect((await due(deleted.id, 'Pacific/Auckland')).dueDate).toBe('2026-12-06');
		// 17:30 Chicago (CST, UTC-6) is 12:30 the next day in Auckland (NZDT, UTC+13).
		expect(await due(timed.id, 'Pacific/Auckland')).toMatchObject({
			dueDate: '2026-12-06',
			dueTime: '12:30',
			version: timed.version
		});
	});

	it('records why each task moved, and history keeps earlier dates on their day (review fix)', async () => {
		await createHousehold('America/Los_Angeles');
		const admin = await createUser('admin');
		const t = await createTask(admin, { name: 'x' });
		const set = await updateTask(admin, t.id, t.version, {
			due: { dueDate: '2026-12-07', dueTime: '' }
		});
		await updateHousehold(admin, { name: 'Home', timeZone: 'Europe/Berlin' });

		const [row] = await db.select().from(task).where(eq(task.id, t.id));
		expect(row.updatedAt.getTime()).toBeGreaterThan(set.updatedAt.getTime());
		const view = buildDetailView(await getTask(admin, t.id), {
			timeZone: 'Europe/Berlin',
			locale: 'en-US',
			now: new Date('2026-12-01T12:00:00Z')
		});
		expect(view.history.map((h) => h.lines)).toEqual([
			[
				'changed the household time zone from America/Los_Angeles to Europe/Berlin; the due date stays Dec 7, 2026'
			],
			['set the due date to Dec 7, 2026'],
			['created this task']
		]);
		expect(view.due.dueDate).toBe('2026-12-07');
	});
});
