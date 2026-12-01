<script lang="ts">
	import { enhance, type SubmitFunction } from '$app/forms';
	import { goto, preloadData, refreshAll, replaceState } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { toast } from '#lib/components/toast.svelte.ts';
	import { listReturnHref } from './list-query.ts';
	import { CATEGORY_DOT } from './category-colors.ts';
	import TaskComments from './TaskComments.svelte';
	import TaskFields from './TaskFields.svelte';
	import TaskHistory from './TaskHistory.svelte';
	import type { TaskFormResult, TaskPageData } from './types.ts';

	type Props = {
		data: TaskPageData;
		/** The full page passes its `form`; the drawer keeps failures locally. */
		form?: TaskFormResult | null;
		saved?: boolean;
		inDrawer?: boolean;
		/** The list's query string, so deleting from the drawer returns to the same filters. */
		listSearch?: string;
	};
	let { data, form = null, saved = false, inDrawer = false, listSearch = '' }: Props = $props();

	let localForm = $state<TaskFormResult | null>(null);
	const anyResult = $derived(inDrawer ? localForm : form);
	// Comment actions tag their failures, so they show by the comments, not the task form.
	const result = $derived(anyResult?.form === 'comment' ? null : anyResult);
	const commentResult = $derived(anyResult?.form === 'comment' ? anyResult : null);
	const t = $derived(data.task);
	const p = $derived(t.permissions);
	const editable = $derived({
		details: p.editDetails,
		status: p.editStatus,
		category: p.editCategory,
		assignment: p.editAssignment
	});
	const canEdit = $derived(Object.values(editable).some(Boolean));
	const values = $derived(
		result?.values ?? {
			name: t.name,
			description: t.description,
			statusId: t.status.id,
			categoryId: t.category?.id ?? '',
			assigneeId: t.assignee.id,
			dueDate: t.due.dueDate,
			dueTime: t.due.dueTime
		}
	);
	const href = $derived(resolve('/(app)/tasks/[id]', { id: t.id }));
	let submitting = $state(false);

	/**
	 * Re-load this task into the drawer (after a save or a conflict) and refresh the list. If it
	 * can't be shown any more (deleted, hidden, signed out), leave the drawer for the full page,
	 * which shows the right error or sign-in, instead of keeping a stale version.
	 */
	async function refreshDrawer() {
		// Refresh first: it reloads the list behind the drawer and clears SvelteKit's preload cache,
		// which would otherwise hand back the task as it was when the drawer opened. refreshAll, not
		// invalidateAll: that one resets page.state, which closes and rebuilds the whole drawer
		// (losing drafts, focus, and scroll position).
		await refreshAll();
		const fresh = await preloadData(href);
		if (fresh.type === 'loaded' && fresh.status === 200) {
			await replaceState(href, { taskDrawer: fresh.data as TaskPageData, listSearch });
		} else {
			await goto(href, { replaceState: true });
		}
	}

	/**
	 * Enhances a form on this task. `success` is the drawer's toast when the action stays on this
	 * task (an action that leaves, like deleting the task, shows the destination's banner instead);
	 * `onSuccess` runs after it worked, in the drawer or on the full page.
	 */
	const submitWith =
		(success: string | null, onSuccess?: () => void): SubmitFunction =>
		() => {
			submitting = true;
			return async ({ result: r, update }) => {
				try {
					if (!inDrawer) {
						await update({ reset: false });
						if (r.type === 'redirect') onSuccess?.();
						// A comment deleted meanwhile: the failure doesn't reload the page's data, so do
						// it here, or the comment would stay on screen with its buttons.
						if (r.type === 'failure' && r.status === 404) await refreshAll();
						return;
					}
					if (r.type === 'redirect' && r.location.startsWith(href)) {
						localForm = null;
						await refreshDrawer();
						onSuccess?.();
						if (success) toast(success);
					} else if (r.type === 'redirect') {
						// Replace the drawer's history entry, so Back doesn't reopen a deleted task.
						// eslint-disable-next-line svelte/no-navigation-without-resolve -- server-issued redirect
						await goto(r.location, { replaceState: true, invalidateAll: true });
					} else if (r.type === 'failure') {
						localForm = r.data as TaskFormResult;
						if (r.status === 409) {
							toast('Someone else changed this task. Showing the latest.');
							localForm = null;
							await refreshDrawer();
						} else if (r.status === 404) {
							// A comment deleted meanwhile: say so and show the comments as they are now.
							toast(localForm.message ?? 'That was already deleted.');
							localForm = null;
							await refreshDrawer();
						}
					} else if (r.type === 'error' && (r.status === 403 || r.status === 404)) {
						toast('That task has changed or is no longer yours.');
						// eslint-disable-next-line svelte/no-navigation-without-resolve -- the list, filters kept
						await goto(listReturnHref(listSearch), { replaceState: true, invalidateAll: true });
					} else if (r.type === 'error') {
						toast('Something went wrong. Please try again.');
					}
				} catch {
					toast('Couldn’t reach the server. Check your connection and try again.');
				} finally {
					submitting = false;
				}
			};
		};
</script>

<article class="flex flex-col gap-6" aria-labelledby="task-title">
	<header class="flex flex-col gap-2">
		<h1 id="task-title" class="text-xl font-semibold break-words {t.done ? 'line-through' : ''}">
			{t.name}
		</h1>
		<p
			class="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-600 dark:text-slate-300"
		>
			<span
				class="rounded-full px-2 py-0.5 text-xs font-medium {t.done
					? 'bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-200'
					: 'bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-200'}"
			>
				{t.status.name}
			</span>
			{#if t.overdue}
				<span
					class="rounded bg-red-100 px-1.5 text-xs font-semibold text-red-800 dark:bg-red-950 dark:text-red-200"
				>
					Overdue
				</span>
			{/if}
			{#if t.dueLabel}<span>Due {t.dueLabel}</span>{/if}
			{#if t.category}
				<span class="flex items-center gap-1.5">
					<span class="size-2 rounded-full {CATEGORY_DOT[t.category.color] ?? 'bg-slate-400'}"
					></span>
					{t.category.name}
				</span>
			{/if}
		</p>
		<p class="text-sm text-slate-500 dark:text-slate-400">
			Assigned to {t.assignee.displayName} · Created by {t.createdBy.displayName} on {t.createdLabel}
		</p>
	</header>

	{#if saved && !inDrawer && !result}
		<p
			role="status"
			class="rounded-md bg-green-50 p-3 text-sm text-green-800 dark:bg-green-950 dark:text-green-200"
		>
			Saved.
		</p>
	{/if}

	{#if result?.conflict}
		<div
			role="alert"
			class="rounded-md bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-100"
		>
			<p>{result.message}</p>
			<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- task URL -->
			<a {href} data-sveltekit-reload class="font-medium underline">Reload this task</a>
		</div>
	{:else if result?.message && !result.errors}
		<p
			role="alert"
			class="rounded-md bg-red-50 p-3 text-sm text-red-800 dark:bg-red-950 dark:text-red-200"
		>
			{result.message}
		</p>
	{/if}

	{#if canEdit}
		<!-- Keyed on the version: inputs keep what was typed (defaultValue), so a newer version of
		     the task (after a save or a conflict) needs fresh inputs, not just a new hidden version. -->
		{#key t.version}
			<form
				method="POST"
				action="{href}?/update"
				class="card flex flex-col gap-4"
				use:enhance={submitWith('Saved.')}
			>
				<input type="hidden" name="version" value={t.version} />
				<input type="hidden" name="listSearch" value={listSearch} />
				<TaskFields
					mode="edit"
					{values}
					errors={result?.errors ?? {}}
					{editable}
					options={data.options}
					readOnly={{ name: t.name, description: t.description, dueLabel: t.dueLabel }}
				/>
				<button class="btn-primary self-start" disabled={submitting}>
					{submitting ? 'Saving…' : 'Save changes'}
				</button>
			</form>
		{/key}
	{/if}

	{#if p.delete}
		<form method="POST" action="{href}?/delete" use:enhance={submitWith(null)}>
			<input type="hidden" name="listSearch" value={listSearch} />
			<button
				class="btn-secondary border-red-300 text-red-700 hover:bg-red-50 dark:border-red-900 dark:text-red-300 dark:hover:bg-red-950"
				disabled={submitting}
			>
				Delete task
			</button>
		</form>
	{/if}

	<TaskComments
		comments={t.comments}
		canComment={p.comment}
		result={commentResult}
		{href}
		{listSearch}
		{submitting}
		{submitWith}
	/>

	<TaskHistory history={t.history} />
</article>
