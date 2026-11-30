<script lang="ts">
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { listActionHref, withListContext } from './list-query.ts';
	import { toast } from '#lib/components/toast.svelte.ts';
	import { CATEGORY_DOT } from './category-colors.ts';
	import type { TaskRow } from '#lib/server/tasks/list-view.ts';

	type Props = {
		row: TaskRow;
		/** Opens the task in the list's drawer; without it (or JavaScript) the link navigates. */
		onopen?: (event: MouseEvent, id: string) => void;
	};
	let { row, onopen }: Props = $props();
	let pending = $state(false);
</script>

<li class="flex items-center gap-3 px-4 py-2">
	{#if row.canToggle}
		<form
			method="POST"
			action={listActionHref(page.url.search, 'toggle')}
			use:enhance={() => {
				pending = true;
				return async ({ result, update }) => {
					try {
						if (result.type === 'failure' && result.status === 409) {
							toast('Someone else just changed this task. Showing the latest.');
							await invalidateAll();
						} else if (result.type === 'error') {
							// 404/403: the task was reassigned, deleted, or is no longer ours to change.
							// Refresh the list rather than replacing it with an error page.
							toast('That task has changed or is no longer yours. Showing the latest.');
							await invalidateAll();
						} else if (result.type === 'failure') {
							const message = (result.data as { message?: string } | undefined)?.message;
							toast(message ?? 'Couldn’t update this task. Try again.');
						} else {
							await update({ reset: false });
						}
					} catch {
						toast('Couldn’t reach the server. Check your connection and try again.');
					} finally {
						pending = false;
					}
				};
			}}
		>
			<input type="hidden" name="taskId" value={row.id} />
			<input type="hidden" name="version" value={row.version} />
			<input type="hidden" name="done" value={row.done ? 'false' : 'true'} />
			<button
				class="flex size-11 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-indigo-600"
				role="checkbox"
				aria-checked={row.done}
				aria-labelledby="task-{row.id}-name"
				disabled={pending}
			>
				<span
					class="flex size-6 items-center justify-center rounded-full border-2 transition-colors {row.done
						? 'border-green-600 bg-green-600 text-white'
						: 'border-slate-400 hover:border-green-600 dark:border-slate-500'}"
					aria-hidden="true"
				>
					{#if row.done}
						<svg
							viewBox="0 0 24 24"
							class="size-4"
							fill="none"
							stroke="currentColor"
							stroke-width="3"
						>
							<path d="M5 12l5 5 9-10" stroke-linecap="round" stroke-linejoin="round" />
						</svg>
					{/if}
				</span>
			</button>
		</form>
	{:else}
		<span class="size-11" aria-hidden="true"></span>
	{/if}

	<div class="min-w-0 flex-1 py-1">
		<p
			id="task-{row.id}-name"
			class="truncate font-medium {row.done
				? 'text-slate-400 line-through dark:text-slate-500'
				: ''}"
		>
			<!-- eslint-disable svelte/no-navigation-without-resolve -- resolved, plus ?list= -->
			<a
				href={withListContext(resolve('/(app)/tasks/[id]', { id: row.id }), page.url.search)}
				class="hover:underline focus-visible:underline"
				onclick={(event) => onopen?.(event, row.id)}
			>
				{row.name}
			</a>
			<!-- eslint-enable svelte/no-navigation-without-resolve -->
		</p>
		{#if row.dueLabel || row.category}
			<p
				class="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-sm text-slate-500 dark:text-slate-400"
			>
				{#if row.overdue}
					<span
						class="rounded bg-red-100 px-1.5 text-xs font-semibold text-red-800 dark:bg-red-950 dark:text-red-200"
					>
						Overdue
					</span>
				{/if}
				{#if row.dueLabel}
					<span class={row.overdue ? 'text-red-700 dark:text-red-400' : ''}>{row.dueLabel}</span>
				{/if}
				{#if row.category}
					<span class="flex items-center gap-1.5">
						<span class="size-2 rounded-full {CATEGORY_DOT[row.category.color] ?? 'bg-slate-400'}"
						></span>
						{row.category.name}
					</span>
				{/if}
			</p>
		{/if}
	</div>

	{#if row.assignee}
		<span
			class="flex size-8 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-sm font-semibold text-indigo-800 dark:bg-indigo-900 dark:text-indigo-100"
			title={row.assignee.displayName}
		>
			<span aria-hidden="true">{row.assignee.initial}</span>
			<span class="sr-only">Assigned to {row.assignee.displayName}</span>
		</span>
	{/if}
</li>
