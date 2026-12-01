<script lang="ts">
	import type { TextPart } from '#lib/shared/text.ts';

	/** Plain text with http(s) links (from `linkify`). Line breaks in the text are kept. */
	let { parts }: { parts: TextPart[] } = $props();
</script>

<!-- Kept on one line: the paragraph preserves whitespace, so formatting would add blank lines. -->
<!-- eslint-disable svelte/no-navigation-without-resolve -- external links people wrote -->
<!-- prettier-ignore -->
<p class="break-words whitespace-pre-line">{#each parts as part, i (i)}{#if part.href}<a href={part.href} target="_blank" rel="noopener noreferrer nofollow" class="text-indigo-700 underline dark:text-indigo-300">{part.text}</a>{:else}{part.text}{/if}{/each}</p>
