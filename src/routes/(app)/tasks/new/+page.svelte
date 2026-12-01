<script lang="ts">
	import { enhance } from '$app/forms';
	import { listReturnHref } from '#lib/components/tasks/list-query.ts';
	import TaskFields from '#lib/components/tasks/TaskFields.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let submitting = $state(false);
	const values = $derived(form?.values ?? { assigneeId: data.defaults.assigneeId });
</script>

<svelte:head><title>New task · Task Away</title></svelte:head>

<p class="mb-4">
	<!-- eslint-disable svelte/no-navigation-without-resolve -- the list, filters kept -->
	<a
		href={listReturnHref(data.listSearch)}
		class="text-sm text-indigo-700 underline dark:text-indigo-300"
	>
		← All tasks
	</a>
	<!-- eslint-enable svelte/no-navigation-without-resolve -->
</p>
<h1 class="mb-4 text-xl font-semibold">New task</h1>

{#if form?.message && !form.errors}
	<p
		role="alert"
		class="mb-4 rounded-md bg-red-50 p-3 text-sm text-red-800 dark:bg-red-950 dark:text-red-200"
	>
		{form.message}
	</p>
{/if}

<form
	method="POST"
	class="card flex flex-col gap-4"
	use:enhance={() => {
		submitting = true;
		return async ({ update }) => {
			try {
				await update({ reset: false });
			} finally {
				submitting = false;
			}
		};
	}}
>
	<input type="hidden" name="listSearch" value={data.listSearch} />
	<TaskFields
		mode="create"
		{values}
		errors={form?.errors ?? {}}
		editable={{ details: true, status: false, category: true, assignment: data.canAssign }}
		options={data.options}
	/>
	<button class="btn-primary self-start" disabled={submitting}>
		{submitting ? 'Adding…' : 'Add task'}
	</button>
</form>
