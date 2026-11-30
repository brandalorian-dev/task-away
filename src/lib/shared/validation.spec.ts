import { describe, expect, it } from 'vitest';
import { fieldErrors, isValidTimeZone, setupSchema } from './validation';

const valid = {
	householdName: 'The Rosses',
	timeZone: 'America/Chicago',
	displayName: 'Dad',
	username: '  Dad.Ross ',
	password: 'correct horse',
	confirmPassword: 'correct horse'
};

describe('isValidTimeZone', () => {
	it('accepts IANA zones and rejects junk', () => {
		expect(isValidTimeZone('America/Chicago')).toBe(true);
		expect(isValidTimeZone('UTC')).toBe(true);
		expect(isValidTimeZone('Mars/Olympus_Mons')).toBe(false);
	});
});

describe('setupSchema', () => {
	it('normalizes the username', () => {
		const result = setupSchema.parse(valid);
		expect(result.username).toBe('dad.ross');
	});

	it('reports mismatched passwords and bad usernames per field', () => {
		const result = setupSchema.safeParse({
			...valid,
			username: 'a!',
			confirmPassword: 'nope'
		});
		expect(result.success).toBe(false);
		if (!result.success) {
			const errors = fieldErrors(result.error);
			expect(errors.username).toBeDefined();
			expect(errors.confirmPassword).toBe('Passwords do not match.');
		}
	});
});
