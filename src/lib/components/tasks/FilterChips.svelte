<script lang="ts">
	type Chip = { label: string; href: string; current: boolean };
	type Props = { label: string; chips: Chip[] };
	let { label, chips }: Props = $props();
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- hrefs are built from the current page URL -->
<div class="flex items-center gap-2">
	<span class="shrink-0 text-xs font-medium text-slate-500 uppercase dark:text-slate-400">
		{label}
	</span>
	<ul class="flex gap-2 overflow-x-auto pb-1" aria-label="{label} filter">
		{#each chips as chip (chip.href)}
			<li class="shrink-0">
				<a
					href={chip.href}
					aria-current={chip.current ? 'true' : undefined}
					data-sveltekit-noscroll
					data-sveltekit-keepfocus
					class="inline-flex min-h-9 items-center rounded-full border px-3 text-sm whitespace-nowrap {chip.current
						? 'border-indigo-600 bg-indigo-600 text-white'
						: 'border-slate-300 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800'}"
				>
					{chip.label}
				</a>
			</li>
		{/each}
	</ul>
</div>
<!-- eslint-enable svelte/no-navigation-without-resolve -->
