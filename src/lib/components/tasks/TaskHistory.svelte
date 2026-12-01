<script lang="ts">
	import type { HistoryItem } from '#lib/server/tasks/detail-view.ts';

	let { history }: { history: HistoryItem[] } = $props();
</script>

{#if history.length > 0}
	<details class="group">
		<summary class="cursor-pointer text-lg font-semibold">
			History <span class="font-normal text-slate-500 dark:text-slate-400">({history.length})</span>
		</summary>
		<ol class="mt-3 flex flex-col gap-3 border-l-2 border-slate-200 pl-4 dark:border-slate-800">
			{#each history as item (item.id)}
				<li class="text-sm">
					{#if item.lines.length === 1}
						<p><span class="font-medium">{item.actorName}</span> {item.lines[0]}</p>
					{:else}
						<p><span class="font-medium">{item.actorName}</span> made these changes:</p>
						<ul class="list-disc pl-5">
							{#each item.lines as line, i (i)}<li>{line}</li>{/each}
						</ul>
					{/if}
					<time datetime={item.whenIso} class="text-slate-500 dark:text-slate-400">
						{item.whenLabel}
					</time>
				</li>
			{/each}
		</ol>
	</details>
{/if}
