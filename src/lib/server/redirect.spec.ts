import { describe, expect, it } from 'vitest';
import { safeRedirect } from './redirect';

const origin = 'https://tasks.example.com';

describe('safeRedirect', () => {
	it('keeps same-origin paths, including query and hash', () => {
		expect(safeRedirect('/tasks?filter=mine#top', origin)).toBe('/tasks?filter=mine#top');
	});

	it.each([
		null,
		'',
		'tasks',
		'//evil.com',
		'/\\evil.com',
		'/\\/evil.com',
		'https://evil.com',
		'/\tevil.com',
		'/%0d%0aSet-Cookie:x'.replace('%0d%0a', '\r\n')
	])('falls back to / for %j', (target) => {
		expect(safeRedirect(target, origin)).toBe('/');
	});
});
