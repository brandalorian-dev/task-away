/**
 * Due-date handling (project plan §6.1, M1 plan §4.3). Server-only: uses Node's built-in Temporal.
 *
 * Due dates are stored as a UTC instant plus `dueHasTime`. A date without a time is stored as
 * 23:59 in the household time zone (D6). All "what day is it" questions are answered in the
 * household time zone, never the server's or the browser's.
 */
import { z } from 'zod';

export type DueValue = { dueAt: Date | null; dueHasTime: boolean };

/** Grouping for open tasks in the task list. */
export type DueBucket = 'overdue' | 'today' | 'tomorrow' | 'this-week' | 'later' | 'none';

export const DUE_BUCKETS: readonly DueBucket[] = [
	'overdue',
	'today',
	'tomorrow',
	'this-week',
	'later',
	'none'
];

const END_OF_DAY = { hour: 23, minute: 59 } as const;

function isValidPlainDate(value: string): boolean {
	try {
		Temporal.PlainDate.from(value, { overflow: 'reject' });
		return true;
	} catch {
		return false;
	}
}

/**
 * Form fields for a due date: `dueDate` (YYYY-MM-DD) and `dueTime` (HH:MM), both optional.
 * Empty strings mean "not set". A time requires a date (D19).
 */
export const dueFieldsSchema = z
	.object({
		dueDate: z
			.string()
			.trim()
			.default('')
			.refine((v) => v === '' || (/^\d{4}-\d{2}-\d{2}$/.test(v) && isValidPlainDate(v)), {
				message: 'Enter a valid date.'
			}),
		dueTime: z
			.string()
			.trim()
			.default('')
			.refine((v) => v === '' || /^([01]\d|2[0-3]):[0-5]\d$/.test(v), {
				message: 'Enter a valid time.'
			})
	})
	.refine((v) => v.dueTime === '' || v.dueDate !== '', {
		path: ['dueTime'],
		message: 'Choose a date for this time.'
	});

export type DueFields = z.infer<typeof dueFieldsSchema>;

function toInstant(date: Date): Temporal.Instant {
	return Temporal.Instant.fromEpochMilliseconds(date.getTime());
}

function localDate(date: Date, timeZone: string): Temporal.PlainDate {
	return toInstant(date).toZonedDateTimeISO(timeZone).toPlainDate();
}

/**
 * Converts form fields to a stored due value. Daylight-saving edge cases use Temporal's
 * 'compatible' rule: a time skipped by spring-forward moves later by the gap; a repeated time in
 * fall-back resolves to its first occurrence.
 */
export function toDue(fields: DueFields, timeZone: string): DueValue {
	if (!fields.dueDate) return { dueAt: null, dueHasTime: false };
	const date = Temporal.PlainDate.from(fields.dueDate, { overflow: 'reject' });
	const time = fields.dueTime
		? Temporal.PlainTime.from(fields.dueTime, { overflow: 'reject' })
		: new Temporal.PlainTime(END_OF_DAY.hour, END_OF_DAY.minute);
	const zoned = date.toZonedDateTime({ timeZone, plainTime: time });
	return { dueAt: new Date(zoned.epochMilliseconds), dueHasTime: !!fields.dueTime };
}

/** Converts a stored due value back to form fields (for editing). */
export function toDueFields(due: DueValue, timeZone: string): DueFields {
	if (!due.dueAt) return { dueDate: '', dueTime: '' };
	const zoned = toInstant(due.dueAt).toZonedDateTimeISO(timeZone);
	return {
		dueDate: zoned.toPlainDate().toString(),
		dueTime: due.dueHasTime ? zoned.toPlainTime().toString({ smallestUnit: 'minute' }) : ''
	};
}

/** Which list section an *open* task belongs in. */
export function dueBucket(dueAt: Date | null, timeZone: string, now = new Date()): DueBucket {
	if (!dueAt) return 'none';
	if (dueAt.getTime() < now.getTime()) return 'overdue';
	const days = localDate(now, timeZone).until(localDate(dueAt, timeZone), {
		largestUnit: 'days'
	}).days;
	if (days <= 0) return 'today';
	if (days === 1) return 'tomorrow';
	if (days <= 6) return 'this-week';
	return 'later';
}

/** True when `instant` falls on the same household-local calendar day as `now` (M1-D12). */
export function isToday(instant: Date, timeZone: string, now = new Date()): boolean {
	return localDate(instant, timeZone).equals(localDate(now, timeZone));
}

/**
 * D16: when the household time zone changes, a date-only due date keeps its calendar date and
 * moves to 23:59 in the new zone. (Timed due dates keep their instant and are not passed here.)
 */
export function recomputeDateOnly(dueAt: Date, fromTimeZone: string, toTimeZone: string): Date {
	const date = localDate(dueAt, fromTimeZone).toString();
	return toDue({ dueDate: date, dueTime: '' }, toTimeZone).dueAt!;
}

/**
 * Short, human-friendly label: "Today", "Tomorrow, 5:00 PM", "Wed", "Dec 7", "Dec 7, 2027".
 * Overdue dates say "Yesterday" or the date; the UI adds the "Overdue" badge separately.
 */
export function formatDue(
	due: DueValue,
	timeZone: string,
	locale = 'en-US',
	now = new Date()
): string {
	if (!due.dueAt) return '';
	const days = localDate(now, timeZone).until(localDate(due.dueAt, timeZone), {
		largestUnit: 'days'
	}).days;
	const sameYear = localDate(now, timeZone).year === localDate(due.dueAt, timeZone).year;

	let day: string;
	if (days === 0) day = 'Today';
	else if (days === 1) day = 'Tomorrow';
	else if (days === -1) day = 'Yesterday';
	else if (days > 1 && days <= 6) {
		day = new Intl.DateTimeFormat(locale, { timeZone, weekday: 'short' }).format(due.dueAt);
	} else {
		day = new Intl.DateTimeFormat(locale, {
			timeZone,
			month: 'short',
			day: 'numeric',
			...(sameYear ? {} : { year: 'numeric' })
		}).format(due.dueAt);
	}

	if (!due.dueHasTime) return day;
	const time = new Intl.DateTimeFormat(locale, {
		timeZone,
		hour: 'numeric',
		minute: '2-digit'
	}).format(due.dueAt);
	return `${day}, ${time}`;
}

/** A due date as a fixed date (no "Today"/"Tomorrow"), for history entries. */
export function formatDueAbsolute(due: DueValue, timeZone: string, locale = 'en-US'): string {
	if (!due.dueAt) return '';
	return new Intl.DateTimeFormat(locale, {
		timeZone,
		month: 'short',
		day: 'numeric',
		year: 'numeric',
		...(due.dueHasTime ? { hour: 'numeric', minute: '2-digit' } : {})
	}).format(due.dueAt);
}

/** The instant the current household-local day began (for "completed today", M1-D12). */
export function startOfLocalDay(timeZone: string, now = new Date()): Date {
	const start = toInstant(now).toZonedDateTimeISO(timeZone).startOfDay();
	return new Date(start.epochMilliseconds);
}
