<script lang="ts">
	import { enhance } from '$app/forms';
	import { CATEGORY_DOT } from '#lib/components/tasks/category-colors.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const active = $derived(data.categories.filter((c) => !c.isArchived));
	const archived = $derived(data.categories.filter((c) => c.isArchived));
	const errorFor = (id: string) =>
		form && 'errors' in form && form.id === id ? form.errors : undefined;
	/** A success message for this row (green). */
	const messageFor = (id: string) =>
		form && form.id === id && 'done' in form ? form.done : undefined;
	/** A failure for this row (red): a field error, or the action's message. */
	const problemFor = (id: string) => {
		if (!form || form.id !== id || 'done' in form) return undefined;
		const errors = 'errors' in form ? form.errors : undefined;
		return errors?.name ?? errors?.color ?? form.message;
	};
	const valueFor = (id: string, key: 'name' | 'color', fallback: string) =>
		form && 'values' in form && form.id === id ? (form.values?.[key] ?? fallback) : fallback;
	let submitting = $state(false);
	const submit = () => {
		submitting = true;
		return async ({ update }: { update: (o?: { reset?: boolean }) => Promise<void> }) => {
			try {
				await update({ reset: false });
			} finally {
				submitting = false;
			}
		};
	};
</script>

<svelte:head><title>Categories · Task Away</title></svelte:head>

{#snippet colorSelect(id: string, selected: string, label: string, automatic = false)}
	<label class="sr-only" for="color-{id}">{label}</label>
	<select id="color-{id}" name="color" class="input w-auto">
		{#if automatic}
			<option value="" selected={!selected}>Automatic color</option>
		{/if}
		{#each data.colors as color (color)}
			<option value={color} selected={color === selected}>{color}</option>
		{/each}
	</select>
{/snippet}

<div class="flex flex-col gap-6">
	<header>
		<h1 class="text-xl font-semibold">Categories</h1>
		<p class="text-slate-600 dark:text-slate-300">
			Rename, recolor, and order the categories everyone picks from. Archiving hides a category from
			pickers and filters; tasks keep it.
		</p>
	</header>

	{#if active.length === 0}
		<p class="card text-center text-slate-600 dark:text-slate-300">No categories yet.</p>
	{:else}
		<ol
			class="card divide-y divide-slate-200 p-0 dark:divide-slate-800"
			aria-label="Active categories"
		>
			{#each active as c, i (c.id)}
				<li class="flex flex-col gap-2 px-4 py-3" aria-label={c.name}>
					<div class="flex flex-wrap items-center gap-2">
						<span
							class="size-3 shrink-0 rounded-full {CATEGORY_DOT[c.color] ?? 'bg-slate-400'}"
							aria-hidden="true"
						></span>
						<form
							method="POST"
							action="?/update"
							class="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:flex-1"
							use:enhance={submit}
						>
							<input type="hidden" name="id" value={c.id} />
							<label class="sr-only" for="name-{c.id}">Name of {c.name}</label>
							<input
								id="name-{c.id}"
								name="name"
								class="input min-w-0 basis-full sm:flex-1 sm:basis-0"
								required
								maxlength="40"
								defaultValue={valueFor(c.id, 'name', c.name)}
								aria-invalid={errorFor(c.id)?.name ? 'true' : undefined}
							/>
							{@render colorSelect(c.id, valueFor(c.id, 'color', c.color), `Color of ${c.name}`)}
							<button class="btn-secondary" disabled={submitting}>Save</button>
						</form>
						<form method="POST" action="?/move" use:enhance={submit} class="flex gap-1">
							<input type="hidden" name="id" value={c.id} />
							<button
								name="direction"
								value="up"
								class="btn-secondary px-2"
								disabled={submitting || i === 0}
								aria-label="Move {c.name} up"
							>
								↑
							</button>
							<button
								name="direction"
								value="down"
								class="btn-secondary px-2"
								disabled={submitting || i === active.length - 1}
								aria-label="Move {c.name} down"
							>
								↓
							</button>
						</form>
						<form method="POST" action="?/archive" use:enhance={submit}>
							<input type="hidden" name="id" value={c.id} />
							<button class="btn-secondary" disabled={submitting} aria-label="Archive {c.name}">
								Archive
							</button>
						</form>
					</div>
					<p class="text-sm text-slate-500 dark:text-slate-400">
						{c.taskCount === 1 ? '1 task' : `${c.taskCount} tasks`}
					</p>
					{#if problemFor(c.id)}
						<p role="alert" class="text-sm text-red-700 dark:text-red-400">{problemFor(c.id)}</p>
					{:else if messageFor(c.id)}
						<p role="status" class="text-sm text-green-700 dark:text-green-400">
							{messageFor(c.id)}
						</p>
					{/if}
				</li>
			{/each}
		</ol>
	{/if}

	<form method="POST" action="?/add" class="card flex flex-col gap-3" use:enhance={submit}>
		<h2 class="font-medium">Add a category</h2>
		<div class="flex flex-wrap items-center gap-2">
			<label class="sr-only" for="name-new">New category name</label>
			{#key messageFor('new') && !errorFor('new') ? form : null}
				<input
					id="name-new"
					name="name"
					class="input min-w-0 basis-full sm:flex-1 sm:basis-0"
					required
					maxlength="40"
					placeholder="Name"
					defaultValue={errorFor('new') ? valueFor('new', 'name', '') : ''}
				/>
			{/key}
			{@render colorSelect('new', valueFor('new', 'color', ''), 'New category color', true)}
			<button class="btn-primary" disabled={submitting}>Add</button>
		</div>
		{#if problemFor('new')}
			<p role="alert" class="text-sm text-red-700 dark:text-red-400">{problemFor('new')}</p>
		{:else if messageFor('new')}
			<p role="status" class="text-sm text-green-700 dark:text-green-400">{messageFor('new')}</p>
		{/if}
	</form>

	{#if archived.length > 0}
		<section aria-labelledby="archived-title" class="flex flex-col gap-2">
			<h2 id="archived-title" class="font-medium">Archived</h2>
			<ul
				class="card divide-y divide-slate-200 p-0 dark:divide-slate-800"
				aria-label="Archived categories"
			>
				{#each archived as c (c.id)}
					<li class="flex flex-col gap-1 px-4 py-3" aria-label={c.name}>
						<div class="flex items-center gap-2">
							<span
								class="size-3 shrink-0 rounded-full {CATEGORY_DOT[c.color] ?? 'bg-slate-400'}"
								aria-hidden="true"
							></span>
							<span class="flex-1 text-slate-600 dark:text-slate-300">{c.name}</span>
							<span class="text-sm text-slate-500 dark:text-slate-400">
								{c.taskCount === 1 ? '1 task' : `${c.taskCount} tasks`}
							</span>
							<form method="POST" action="?/restore" use:enhance={submit}>
								<input type="hidden" name="id" value={c.id} />
								<button class="btn-secondary" disabled={submitting} aria-label="Restore {c.name}">
									Restore
								</button>
							</form>
						</div>
						{#if problemFor(c.id)}
							<p role="alert" class="text-sm text-red-700 dark:text-red-400">{problemFor(c.id)}</p>
						{:else if messageFor(c.id)}
							<!-- Shown here too: an archived category moves to this list, so this is where
							     "Archived." is seen. -->
							<p role="status" class="text-sm text-green-700 dark:text-green-400">
								{messageFor(c.id)}
							</p>
						{/if}
					</li>
				{/each}
			</ul>
		</section>
	{/if}
</div>
