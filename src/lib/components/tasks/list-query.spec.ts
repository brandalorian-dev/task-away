import { describe, expect, it } from 'vitest';
import { listHref } from './list-query';

describe('listHref', () => {
	it('sets and removes filters, keeping the others', () => {
		expect(listHref('?who=a&category=b', { who: 'c' })).toBe('/?who=c&category=b');
		expect(listHref('?who=a&category=b', { who: undefined })).toBe('/?category=b');
		expect(listHref('', { completed: 'all' })).toBe('/?completed=all');
	});

	it('drops one-off parameters (paging, banners) and returns / when nothing is left', () => {
		expect(listHref('?page=3&passwordChanged=1&who=a', { who: undefined })).toBe('/');
		expect(listHref('?page=2', { page: '3' })).toBe('/?page=3');
	});
});
