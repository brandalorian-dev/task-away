import { describe, expect, it } from 'vitest';
import { initialOf, linkify } from './text';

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

describe('linkify', () => {
	it('turns http(s) URLs into links and leaves everything else as text', () => {
		expect(linkify('see https://example.org/a?b=1 now')).toEqual([
			{ text: 'see ' },
			{ text: 'https://example.org/a?b=1', href: 'https://example.org/a?b=1' },
			{ text: ' now' }
		]);
		expect(linkify('no links, javascript:alert(1) or <b>tags</b>')).toEqual([
			{ text: 'no links, javascript:alert(1) or <b>tags</b>' }
		]);
	});

	it('leaves sentence punctuation outside the link but keeps balanced brackets', () => {
		expect(linkify('Go to http://x.org.')).toEqual([
			{ text: 'Go to ' },
			{ text: 'http://x.org', href: 'http://x.org' },
			{ text: '.' }
		]);
		expect(linkify('https://example.org/items[1] and {https://x.org/{id}}.')).toEqual([
			{ text: 'https://example.org/items[1]', href: 'https://example.org/items[1]' },
			{ text: ' and {' },
			{ text: 'https://x.org/{id}', href: 'https://x.org/{id}' },
			{ text: '}.' }
		]);
		expect(linkify('(https://en.wikipedia.org/wiki/Fish_(food))')[1]).toEqual({
			text: 'https://en.wikipedia.org/wiki/Fish_(food)',
			href: 'https://en.wikipedia.org/wiki/Fish_(food)'
		});
	});
});
