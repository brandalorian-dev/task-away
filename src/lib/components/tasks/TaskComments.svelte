<script lang="ts">
	import { enhance, type SubmitFunction } from '$app/forms';
	import LinkedText from '#lib/components/LinkedText.svelte';
	import type { CommentItem } from '#lib/server/tasks/detail-view.ts';
	import type { TaskFormResult } from './types.ts';

	type Props = {
		comments: CommentItem[];
		canComment: boolean;
		/** The last comment action's failure, if any. */
		result: TaskFormResult | null;
		/** The task page URL; actions are posted to it. */
		href: string;
		listSearch: string;
		submitting: boolean;
		submitWith: (success: string | null, onSuccess?: () => void) => SubmitFunction;
	};
	let { comments, canComment, result, href, listSearch, submitting, submitWith }: Props = $props();

	// Inputs keep what was typed (defaultValue), so each one is rebuilt only when its own content
	// should reset: an edit box when that comment changes, the add box after a successful add.
	// Changes to other comments (or a refresh bringing in new ones) leave drafts alone.
	let addRound = $state(0);
	const addError = $derived(!result?.commentId ? result?.errors?.body : undefined);
	const errorFor = (id: string) => (result?.commentId === id ? result.errors?.body : undefined);
	const messageFor = (id: string) =>
		result?.commentId === id && !result.errors ? result.message : undefined;
	const visibleCount = $derived(comments.filter((c) => !c.deleted).length);
</script>

<section id="comments" aria-labelledby="comments-title" class="flex flex-col gap-3">
	<h2 id="comments-title" class="text-lg font-semibold">
		Comments <span class="font-normal text-slate-500 dark:text-slate-400">({visibleCount})</span>
	</h2>

	{#if comments.length === 0}
		<p class="text-sm text-slate-500 dark:text-slate-400">No comments yet.</p>
	{:else}
		<ul class="flex flex-col gap-3">
			{#each comments as c (c.id)}
				<li
					id="comment-{c.id}"
					class="card flex flex-col gap-2 p-3"
					aria-label="Comment by {c.authorName}"
				>
					<p class="text-sm text-slate-500 dark:text-slate-400">
						<span class="font-medium text-slate-800 dark:text-slate-100">{c.authorName}</span>
						· <time datetime={c.whenIso}>{c.whenLabel}</time>{#if c.edited && !c.deleted}
							· edited{/if}
					</p>
					{#if c.deleted}
						<p class="text-sm text-slate-500 italic dark:text-slate-400">Comment deleted</p>
					{:else}
						<LinkedText parts={c.parts} />
					{/if}
					{#if messageFor(c.id)}
						<p role="alert" class="text-sm text-red-700 dark:text-red-400">{messageFor(c.id)}</p>
					{/if}
					{#if c.canEdit || c.canDelete}
						<div class="flex flex-wrap items-start gap-3 text-sm">
							{#if c.canEdit}
								{#key c.body}
									<details class="open:w-full" open={!!errorFor(c.id)}>
										<summary class="cursor-pointer text-indigo-700 underline dark:text-indigo-300">
											Edit
										</summary>
										<form
											method="POST"
											action="{href}?/editComment"
											class="mt-2 flex flex-col gap-2"
											use:enhance={submitWith('Comment updated.')}
										>
											<input type="hidden" name="commentId" value={c.id} />
											<input type="hidden" name="listSearch" value={listSearch} />
											<textarea
												name="body"
												rows="3"
												maxlength="2000"
												required
												class="input"
												aria-label="Edit comment by {c.authorName}"
												aria-invalid={errorFor(c.id) ? 'true' : undefined}
												defaultValue={errorFor(c.id) ? (result?.values?.body ?? c.body) : c.body}
											></textarea>
											{#if errorFor(c.id)}
												<p class="text-sm text-red-700 dark:text-red-400">{errorFor(c.id)}</p>
											{/if}
											<button class="btn-primary self-start" disabled={submitting}>
												Save comment
											</button>
										</form>
									</details>
								{/key}
							{/if}
							{#if c.canDelete}
								<form
									method="POST"
									action="{href}?/deleteComment"
									use:enhance={submitWith('Comment deleted.')}
								>
									<input type="hidden" name="commentId" value={c.id} />
									<input type="hidden" name="listSearch" value={listSearch} />
									<button
										class="text-red-700 underline dark:text-red-300"
										aria-label="Delete comment by {c.authorName}"
										disabled={submitting}
									>
										Delete
									</button>
								</form>
							{/if}
						</div>
					{/if}
				</li>
			{/each}
		</ul>
	{/if}

	{#if canComment}
		<form
			method="POST"
			action="{href}?/addComment"
			class="flex flex-col gap-2"
			use:enhance={submitWith('Comment added.', () => addRound++)}
		>
			<input type="hidden" name="listSearch" value={listSearch} />
			<label for="new-comment" class="text-sm font-medium text-slate-700 dark:text-slate-200">
				Add a comment
			</label>
			{#key addRound}
				<textarea
					id="new-comment"
					name="body"
					rows="3"
					maxlength="2000"
					required
					class="input"
					aria-invalid={addError ? 'true' : undefined}
					aria-describedby={addError ? 'new-comment-error' : undefined}
					defaultValue={addError ? (result?.values?.body ?? '') : ''}></textarea>
			{/key}
			{#if addError}
				<p id="new-comment-error" class="text-sm text-red-700 dark:text-red-400">{addError}</p>
			{/if}
			<button class="btn-primary self-start" disabled={submitting}>Add comment</button>
		</form>
	{/if}
</section>
