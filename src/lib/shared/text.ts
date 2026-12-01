const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

/**
 * The first user-perceived character of a name, uppercased, for avatars. Uses grapheme
 * segmentation so emoji and combined characters aren't split into broken halves.
 */
export function initialOf(name: string): string {
	const first = segmenter.segment(name.trim())[Symbol.iterator]().next();
	return first.done ? '?' : first.value.segment.toLocaleUpperCase();
}

export type TextPart = { text: string; href?: undefined } | { text: string; href: string };

const URL_PATTERN = /\bhttps?:\/\/[^\s<>"]+/gi;
// Characters that usually end a sentence rather than a URL ("see https://x.org.").
const TRAILING = /[.,;:!?'")\]}]+$/;

/**
 * Splits plain text into text and link parts, for comments (M1-D9): only http(s) URLs become
 * links, nothing else is interpreted. Rendered as text nodes, so there's no HTML injection.
 */
export function linkify(text: string): TextPart[] {
	const parts: TextPart[] = [];
	let last = 0;
	for (const match of text.matchAll(URL_PATTERN)) {
		let url = match[0];
		const trailing = url.match(TRAILING)?.[0] ?? '';
		// Keep a closing bracket that has its opening partner inside the URL (Wikipedia links).
		let cut = trailing.length;
		if (trailing.startsWith(')') && url.slice(0, -cut).includes('(')) cut -= 1;
		url = url.slice(0, url.length - cut);
		const start = match.index;
		if (start > last) parts.push({ text: text.slice(last, start) });
		parts.push({ text: url, href: url });
		last = start + url.length;
	}
	if (last < text.length) parts.push({ text: text.slice(last) });
	return parts;
}
