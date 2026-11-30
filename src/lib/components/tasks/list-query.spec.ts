import { describe, expect, it } from 'vitest';
import { listActionHref, listHref, listReturnHref } from './list-query';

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

describe('form actions on the list', () => {
	it('keep the current filters in the action URL', () => {
		expect(listActionHref('?who=a&page=2', 'toggle')).toBe('?who=a&page=2&/toggle');
		expect(listActionHref('', 'toggle')).toBe('?/toggle');
	});

	it('return to the same filtered list without the action key', () => {
		expect(listReturnHref('?who=a&page=2&/toggle')).toBe('/?who=a&page=2');
		expect(listReturnHref('?/toggle')).toBe('/');
	});

	it('never leak an action key into filter links', () => {
		expect(listHref('?who=a&/toggle', { category: 'b' })).toBe('/?who=a&category=b');
	});
});
