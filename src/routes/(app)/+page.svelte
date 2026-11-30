<script lang="ts">
	import { page } from '$app/state';
	import FilterChips from '#lib/components/tasks/FilterChips.svelte';
	import TaskRow from '#lib/components/tasks/TaskRow.svelte';
	import { listHref } from '#lib/components/tasks/list-query.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const withParams = (changes: Record<string, string | undefined>) =>
		listHref(page.url.search, changes);

	const whoChips = $derived([
		{ label: 'Everyone', href: withParams({ who: undefined }), current: !data.filters.who },
		...data.options.members.map((m) => ({
			label: m.displayName,
			href: withParams({ who: m.id }),
			current: data.filters.who === m.id
		}))
	]);
	const categoryChips = $derived([
		{ label: 'All', href: withParams({ category: undefined }), current: !data.filters.category },
		...data.options.categories.map((c) => ({
			label: c.name,
			href: withParams({ category: c.id }),
			current: data.filters.category === c.id
		}))
	]);
	const statusChips = $derived([
		{ label: 'All', href: withParams({ status: undefined }), current: !data.filters.status },
		...data.options.statuses.map((s) => ({
			label: s.name,
			href: withParams({ status: s.id }),
			current: data.filters.status === s.id
		}))
	]);
	const isEmpty = $derived(data.sections.length === 0 && data.completed.length === 0);
	// Completed tasks are paged by offset; open tasks always show in full.
	const olderHref = $derived(listHref(page.url.search, { page: String(data.filters.page + 1) }));
	const newerHref = $derived(
		listHref(page.url.search, {
			page: data.filters.page > 2 ? String(data.filters.page - 1) : undefined
		})
	);
</script>

<svelte:head><title>{data.household.name} · Task Away</title></svelte:head>

{#if page.url.searchParams.has('passwordChanged')}
	<p
		role="status"
		class="mb-4 rounded-md bg-green-50 p-3 text-sm text-green-800 dark:bg-green-950 dark:text-green-200"
	>
		Password changed. Other devices have been signed out.
	</p>
{/if}

<header class="mb-4">
	{#if data.isParent}
		<h1 class="text-xl font-semibold">Hi, {data.user.displayName}</h1>
		<p class="text-slate-600 dark:text-slate-300">Here’s what the family has on.</p>
	{:else}
		<h1 class="text-xl font-semibold">My tasks</h1>
		<p class="text-slate-600 dark:text-slate-300">
			Hi, {data.user.displayName}! Here’s what’s on your list.
		</p>
	{/if}
</header>

{#if form?.message}
	<p
		role="alert"
		class="mb-4 rounded-md bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-100"
	>
		{form.message}
	</p>
{/if}

<!-- eslint-disable svelte/no-navigation-without-resolve -- hrefs are built from the current page URL -->
<section aria-label="Filters" class="mb-6 flex flex-col gap-2">
	{#if data.isParent}
		<FilterChips label="Who" chips={whoChips} />
	{/if}
	{#if data.options.categories.length > 0}
		<FilterChips label="Category" chips={categoryChips} />
	{/if}
	{#if data.isParent}
		<FilterChips label="Status" chips={statusChips} />
	{/if}
</section>

{#if isEmpty}
	<div class="card text-center">
		{#if data.filters.page > 1}
			<p class="font-medium">No more completed tasks.</p>
			<a
				href={withParams({ page: undefined })}
				class="mt-2 inline-block text-sm text-indigo-700 underline dark:text-indigo-300"
			>
				Back to the first page
			</a>
		{:else if data.isFiltered}
			<p class="font-medium">No tasks match these filters.</p>
			<a href="/" class="mt-2 inline-block text-sm text-indigo-700 underline dark:text-indigo-300">
				Clear filters
			</a>
		{:else if data.isParent}
			<p class="font-medium">No tasks yet.</p>
		{:else}
			<p class="font-medium">Nothing to do. Nice!</p>
		{/if}
	</div>
{/if}

<div class="flex flex-col gap-6">
	{#each data.sections as section (section.key)}
		<section aria-labelledby="section-{section.key}">
			<h2
				id="section-{section.key}"
				class="mb-2 text-sm font-semibold tracking-wide uppercase {section.key === 'overdue'
					? 'text-red-700 dark:text-red-400'
					: 'text-slate-500 dark:text-slate-400'}"
			>
				{section.title}
				<span class="font-normal">({section.rows.length})</span>
			</h2>
			<ul class="card divide-y divide-slate-200 p-0 dark:divide-slate-800">
				{#each section.rows as row (row.id)}
					<TaskRow {row} />
				{/each}
			</ul>
		</section>
	{/each}

	{#if data.completed.length > 0}
		<section aria-labelledby="section-completed">
			<h2
				id="section-completed"
				class="mb-2 text-sm font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400"
			>
				{data.filters.showCompleted ? 'Completed' : 'Done today'}
				<span class="font-normal">({data.completed.length})</span>
			</h2>
			<ul class="card divide-y divide-slate-200 p-0 dark:divide-slate-800">
				{#each data.completed as row (row.id)}
					<TaskRow {row} />
				{/each}
			</ul>
		</section>
	{/if}

	<nav aria-label="Completed tasks" class="flex flex-wrap gap-4 text-sm">
		{#if data.filters.page > 1}
			<a
				href={newerHref}
				data-sveltekit-noscroll
				class="text-indigo-700 underline dark:text-indigo-300"
			>
				{data.filters.showCompleted ? 'Newer completed tasks' : 'Previous'}
			</a>
		{/if}
		{#if data.hasMoreCompleted}
			<a
				href={olderHref}
				data-sveltekit-noscroll
				class="text-indigo-700 underline dark:text-indigo-300"
			>
				{data.filters.showCompleted ? 'Older completed tasks' : 'More done today'}
			</a>
		{/if}
		{#if data.filters.doneStatusSelected}
			<!-- A done status filter always shows every completed task. -->
		{:else if data.filters.showCompleted}
			<a
				href={withParams({ completed: undefined })}
				class="text-indigo-700 underline dark:text-indigo-300"
			>
				Hide older completed tasks
			</a>
		{:else}
			<a
				href={withParams({ completed: 'all' })}
				class="text-indigo-700 underline dark:text-indigo-300"
			>
				Show completed tasks
			</a>
		{/if}
	</nav>
</div>
<!-- eslint-enable svelte/no-navigation-without-resolve -->
