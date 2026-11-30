import { describe, expect, it } from 'vitest';
import { parsePage } from './list-view';

describe('parsePage', () => {
	it.each([
		['3', 3],
		[null, 1],
		['0', 1],
		['-2', 1],
		['2.5', 1],
		['Infinity', 1],
		['1e20', 1],
		['abc', 1],
		['100000', 100000],
		['100001', 1]
	])('%j → %i', (value, page) => {
		expect(parsePage(value)).toBe(page);
	});
});
