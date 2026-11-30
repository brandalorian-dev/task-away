import { describe, expect, it } from 'vitest';
import {
	listActionHref,
	listHref,
	listReturnHref,
	withBanner,
	withListContext
} from './list-query';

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

describe('carrying the list context to task pages', () => {
	it('attaches the filters (not paging or banners) as one encoded parameter', () => {
		expect(withListContext('/tasks/1', '?who=a&category=b&page=2&deleted=x')).toBe(
			'/tasks/1?list=who%3Da%26category%3Db'
		);
		expect(withListContext('/tasks/1', '?page=2')).toBe('/tasks/1');
		expect(withListContext('/tasks/new', '?who=a&b', { for: 'a&b' })).toBe(
			'/tasks/new?for=a%26b&list=who%3Da%26b%3D'
		);
	});

	it('round-trips back to the same list, with a banner', () => {
		const list = new URL(withListContext('/tasks/1', '?who=a'), 'http://x').searchParams.get(
			'list'
		);
		expect(withBanner(listReturnHref(list ?? ''), 'deleted', 'id')).toBe('/?who=a&deleted=id');
		expect(withBanner(listReturnHref(''), 'created')).toBe('/?created=1');
		// Never anything but a list URL, whatever is sent.
		expect(listReturnHref('//evil.example/?x')).toBe('/');
		expect(listReturnHref('https://evil.example/')).toMatch(/^\/\?/);
	});
});
