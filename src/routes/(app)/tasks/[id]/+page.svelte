<script lang="ts">
	import { listReturnHref } from '#lib/components/tasks/list-query.ts';
	import TaskDetail from '#lib/components/tasks/TaskDetail.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
</script>

<svelte:head><title>{data.task.name} · Task Away</title></svelte:head>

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
<TaskDetail {data} {form} saved={data.saved} listSearch={data.listSearch} />
