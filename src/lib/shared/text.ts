const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

/**
 * The first user-perceived character of a name, uppercased, for avatars. Uses grapheme
 * segmentation so emoji and combined characters aren't split into broken halves.
 */
export function initialOf(name: string): string {
	const first = segmenter.segment(name.trim())[Symbol.iterator]().next();
	return first.done ? '?' : first.value.segment.toLocaleUpperCase();
}
