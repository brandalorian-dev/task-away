import { describe, expect, it } from 'vitest';
import { initialOf } from './text';

describe('initialOf', () => {
	it.each([
		['sam', 'S'],
		['  Robin ', 'R'],
		['😀Sam', '😀'],
		['👩‍👧 Mom', '👩‍👧'], // a ZWJ family emoji is one grapheme
		['éva', 'É'],
		['', '?'],
		['   ', '?']
	])('%j → %j', (name, initial) => {
		expect(initialOf(name)).toBe(initial);
	});
});
