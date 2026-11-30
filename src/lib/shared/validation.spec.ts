import { describe, expect, it } from 'vitest';
import { fieldErrors, isValidTimeZone, memberSchema, setupSchema } from './validation';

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

describe('memberSchema', () => {
	const schema = memberSchema(6);
	const base = { displayName: 'Sam', username: 'Sam', confirmSecret: '' };

	it('accepts a child with a 6–12 digit PIN', () => {
		const v = schema.parse({
			...base,
			role: 'child',
			credentialKind: 'pin',
			secret: '123456',
			confirmSecret: '123456'
		});
		expect(v).toMatchObject({ username: 'sam', role: 'child', credentialKind: 'pin' });
	});

	it.each(['12345', '1234567890123', '12a456'])('rejects the PIN %j', (pin) => {
		const r = schema.safeParse({
			...base,
			role: 'child',
			credentialKind: 'pin',
			secret: pin,
			confirmSecret: pin
		});
		expect(r.success).toBe(false);
		if (!r.success) expect(fieldErrors(r.error).secret).toBe('PINs are 6–12 digits.');
	});

	it('forces parents to use a password, even if a PIN is submitted', () => {
		const r = schema.safeParse({
			...base,
			role: 'parent',
			credentialKind: 'pin',
			secret: '123456',
			confirmSecret: '123456'
		});
		expect(r.success).toBe(false);
		if (!r.success) expect(fieldErrors(r.error).secret).toBe('At least 8 characters.');
		const ok = schema.parse({
			...base,
			role: 'parent',
			credentialKind: 'pin',
			secret: 'long enough',
			confirmSecret: 'long enough'
		});
		expect(ok.credentialKind).toBe('password');
	});

	it('reports mismatched confirmation', () => {
		const r = schema.safeParse({
			...base,
			role: 'child',
			credentialKind: 'pin',
			secret: '123456',
			confirmSecret: '654321'
		});
		expect(r.success).toBe(false);
		if (!r.success) expect(fieldErrors(r.error).confirmSecret).toBe('PINs do not match.');
	});
});
