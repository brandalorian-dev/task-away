import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '#lib/server/db/index.ts';
import { category, task } from '#lib/server/db/schema.ts';
import {
	createHousehold,
	createUser,
	getStatuses,
	resetData
} from '#lib/server/testing/fixtures.ts';

beforeEach(resetData);

describe('core task schema', () => {
	it('seeds the three default statuses, with To Do as the only default', async () => {
		const { rows } = await getStatuses();
		expect(rows.map((s) => [s.name, s.kind, s.isDefault])).toEqual([
			['To Do', 'open', true],
			['In Progress', 'active', false],
			['Done', 'done', false]
		]);
	});

	it('defaults child PIN length to 6 for new households (M1-D11)', async () => {
		const h = await createHousehold();
		expect(h.settings.pinMinLength).toBe(6);
	});

	it('rejects a due time without a due date (D19)', async () => {
		const parent = await createUser('parent');
		const { todo } = await getStatuses();
		await expect(
			db.insert(task).values({
				name: 'Bad',
				statusId: todo.id,
				assignerId: parent.id,
				assigneeId: parent.id,
				dueHasTime: true
			})
		).rejects.toThrow();
	});

	it('enforces unique active category names case-insensitively, but allows reuse after archiving', async () => {
		await db.insert(category).values({ name: 'Chores' });
		await expect(db.insert(category).values({ name: 'chores' })).rejects.toThrow();
		await db.update(category).set({ isArchived: true });
		await expect(db.insert(category).values({ name: 'CHORES' })).resolves.toBeDefined();
	});

	it('rejects unknown category colors', async () => {
		await expect(
			db.insert(category).values({ name: 'X', color: 'chartreuse' as never })
		).rejects.toThrow();
	});
});
