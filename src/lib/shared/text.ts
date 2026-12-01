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
const TRAILING = new Set(['.', ',', ';', ':', '!', '?', "'", '"', ')', ']', '}']);
const OPENER: Record<string, string> = { ')': '(', ']': '[', '}': '{' };

const count = (text: string, ch: string) => text.split(ch).length - 1;

/** Drops trailing punctuation, but keeps a closing bracket whose partner is inside the URL. */
function trimUrl(url: string): string {
	while (url.length > 0) {
		const last = url[url.length - 1];
		if (!TRAILING.has(last)) break;
		const opener = OPENER[last];
		if (opener && count(url, opener) >= count(url, last)) break;
		url = url.slice(0, -1);
	}
	return url;
}

/**
 * Splits plain text into text and link parts, for comments (M1-D9): only http(s) URLs become
 * links, nothing else is interpreted. Rendered as text nodes, so there's no HTML injection.
 */
export function linkify(text: string): TextPart[] {
	const parts: TextPart[] = [];
	let last = 0;
	for (const match of text.matchAll(URL_PATTERN)) {
		const url = trimUrl(match[0]);
		const start = match.index;
		if (start > last) parts.push({ text: text.slice(last, start) });
		parts.push({ text: url, href: url });
		last = start + url.length;
	}
	if (last < text.length) parts.push({ text: text.slice(last) });
	return parts;
}
