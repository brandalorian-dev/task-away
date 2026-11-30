import { describe, expect, it } from 'vitest';
import {
	dueBucket,
	dueFieldsSchema,
	formatDue,
	isToday,
	startOfLocalDay,
	recomputeDateOnly,
	toDue,
	toDueFields
} from './due-date';

const CHICAGO = 'America/Chicago';
const LONDON = 'Europe/London';
const LORD_HOWE = 'Australia/Lord_Howe'; // 30-minute DST shift

const iso = (d: Date | null) => d?.toISOString();

describe('dueFieldsSchema', () => {
	it('accepts empty, date-only, and date+time', () => {
		expect(dueFieldsSchema.parse({})).toEqual({ dueDate: '', dueTime: '' });
		expect(dueFieldsSchema.parse({ dueDate: '2026-12-05' }).dueDate).toBe('2026-12-05');
		expect(dueFieldsSchema.parse({ dueDate: '2026-12-05', dueTime: '17:30' }).dueTime).toBe(
			'17:30'
		);
	});

	it.each([
		[{ dueDate: '2026-02-30' }, 'dueDate'],
		[{ dueDate: '12/05/2026' }, 'dueDate'],
		[{ dueDate: '2026-12-05', dueTime: '24:00' }, 'dueTime'],
		[{ dueTime: '09:00' }, 'dueTime'] // D19
	])('rejects %j', (input, field) => {
		const result = dueFieldsSchema.safeParse(input);
		expect(result.success).toBe(false);
		expect(result.error?.issues[0].path[0]).toBe(field);
	});
});

describe('toDue / toDueFields', () => {
	it('stores a date-only due date as 23:59 household time (D6)', () => {
		const due = toDue({ dueDate: '2026-12-05', dueTime: '' }, CHICAGO);
		expect(due).toEqual({ dueAt: new Date('2026-12-06T05:59:00Z'), dueHasTime: false });
		expect(toDueFields(due, CHICAGO)).toEqual({ dueDate: '2026-12-05', dueTime: '' });
	});

	it('stores a timed due date and round-trips it', () => {
		const due = toDue({ dueDate: '2026-07-04', dueTime: '17:30' }, CHICAGO);
		expect(iso(due.dueAt)).toBe('2026-07-04T22:30:00.000Z'); // CDT, UTC-5
		expect(due.dueHasTime).toBe(true);
		expect(toDueFields(due, CHICAGO)).toEqual({ dueDate: '2026-07-04', dueTime: '17:30' });
	});

	it('returns no due date for empty fields', () => {
		expect(toDue({ dueDate: '', dueTime: '' }, CHICAGO)).toEqual({
			dueAt: null,
			dueHasTime: false
		});
	});

	describe('daylight saving', () => {
		it('moves a time skipped by spring-forward later by the gap (Chicago, Mar 8 2026)', () => {
			// 02:30 does not exist; 02:00 → 03:00 CDT.
			expect(iso(toDue({ dueDate: '2026-03-08', dueTime: '02:30' }, CHICAGO).dueAt)).toBe(
				'2026-03-08T08:30:00.000Z' // 03:30 CDT
			);
		});

		it('picks the first occurrence of a time repeated by fall-back (Chicago, Nov 1 2026)', () => {
			expect(iso(toDue({ dueDate: '2026-11-01', dueTime: '01:30' }, CHICAGO).dueAt)).toBe(
				'2026-11-01T06:30:00.000Z' // 01:30 CDT, not CST
			);
		});

		it('handles London spring-forward (Mar 29 2026)', () => {
			expect(iso(toDue({ dueDate: '2026-03-29', dueTime: '01:30' }, LONDON).dueAt)).toBe(
				'2026-03-29T01:30:00.000Z' // 02:30 BST
			);
		});

		it('handles Lord Howe’s 30-minute shift (Oct 4 2026)', () => {
			// 02:00 → 02:30; 02:15 is skipped and moves 30 minutes later to 02:45 (+11:00).
			expect(iso(toDue({ dueDate: '2026-10-04', dueTime: '02:15' }, LORD_HOWE).dueAt)).toBe(
				'2026-10-03T15:45:00.000Z'
			);
		});

		it('keeps date-only due dates at 23:59 local on DST-change days', () => {
			expect(iso(toDue({ dueDate: '2026-03-08', dueTime: '' }, CHICAGO).dueAt)).toBe(
				'2026-03-09T04:59:00.000Z' // 23:59 CDT
			);
		});
	});
});

describe('dueBucket', () => {
	// 2026-11-30 12:00 in Chicago (CST, UTC-6), a Monday.
	const now = new Date('2026-11-30T18:00:00Z');
	const due = (date: string, time = '') => toDue({ dueDate: date, dueTime: time }, CHICAGO).dueAt;

	it.each([
		[null, 'none'],
		[due('2026-11-29'), 'overdue'],
		[due('2026-11-30', '09:00'), 'overdue'], // earlier today
		[due('2026-11-30', '15:00'), 'today'],
		[due('2026-11-30'), 'today'], // date-only: due until 23:59
		[due('2026-12-01'), 'tomorrow'],
		[due('2026-12-02'), 'this-week'],
		[due('2026-12-06'), 'this-week'], // 6 days out
		[due('2026-12-07'), 'later']
	] as const)('%s → %s', (dueAt, bucket) => {
		expect(dueBucket(dueAt, CHICAGO, now)).toBe(bucket);
	});

	it('switches at household midnight, not UTC midnight', () => {
		const dec1 = due('2026-12-01');
		expect(dueBucket(dec1, CHICAGO, new Date('2026-12-01T05:59:00Z'))).toBe('tomorrow'); // Nov 30, 23:59
		expect(dueBucket(dec1, CHICAGO, new Date('2026-12-01T06:00:00Z'))).toBe('today'); // Dec 1, 00:00
	});
});

describe('isToday', () => {
	it('compares household-local calendar days', () => {
		const now = new Date('2026-12-01T03:00:00Z'); // Nov 30, 21:00 in Chicago
		expect(isToday(new Date('2026-11-30T15:00:00Z'), CHICAGO, now)).toBe(true);
		expect(isToday(new Date('2026-12-01T06:30:00Z'), CHICAGO, now)).toBe(false);
	});
});

describe('recomputeDateOnly (D16)', () => {
	it('keeps the calendar date and moves to 23:59 in the new zone', () => {
		const chicago = toDue({ dueDate: '2026-12-05', dueTime: '' }, CHICAGO).dueAt!;
		expect(iso(recomputeDateOnly(chicago, CHICAGO, LONDON))).toBe('2026-12-05T23:59:00.000Z');
	});
});

describe('formatDue', () => {
	const now = new Date('2026-11-30T18:00:00Z'); // Mon Nov 30, noon in Chicago
	const fmt = (date: string, time = '') =>
		formatDue(toDue({ dueDate: date, dueTime: time }, CHICAGO), CHICAGO, 'en-US', now);

	it.each([
		['2026-11-30', '', 'Today'],
		['2026-12-01', '17:00', 'Tomorrow, 5:00 PM'],
		['2026-11-29', '', 'Yesterday'],
		['2026-12-03', '', 'Thu'],
		['2026-12-15', '', 'Dec 15'],
		['2027-01-15', '08:05', 'Jan 15, 2027, 8:05 AM']
	])('%s %s → %s', (date, time, label) => {
		expect(fmt(date, time)).toBe(label);
	});

	it('is empty without a due date', () => {
		expect(formatDue({ dueAt: null, dueHasTime: false }, CHICAGO)).toBe('');
	});
});

describe('startOfLocalDay', () => {
	it('returns household midnight as a UTC instant', () => {
		const now = new Date('2026-12-01T03:00:00Z'); // Nov 30, 21:00 in Chicago
		expect(iso(startOfLocalDay(CHICAGO, now))).toBe('2026-11-30T06:00:00.000Z');
	});
});
