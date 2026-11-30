<script lang="ts">
	import { resolve } from '$app/paths';
	import TaskDetail from '#lib/components/tasks/TaskDetail.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
</script>

<svelte:head><title>{data.task.name} · Task Away</title></svelte:head>

<p class="mb-4">
	<a href={resolve('/(app)')} class="text-sm text-indigo-700 underline dark:text-indigo-300">
		← All tasks
	</a>
</p>
<TaskDetail {data} {form} saved={data.saved} />
