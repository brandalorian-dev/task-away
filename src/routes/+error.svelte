<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';

	const titles: Record<number, string> = {
		403: 'You don’t have access to this',
		404: 'We couldn’t find that page',
		500: 'Something went wrong'
	};
	const title = $derived(titles[page.status] ?? 'Something went wrong');
</script>

<svelte:head><title>{title} · Task Away</title></svelte:head>

<main
	class="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 p-6 text-center"
>
	<p class="text-sm font-semibold text-indigo-600 dark:text-indigo-400">{page.status}</p>
	<h1 class="text-2xl font-semibold">{title}</h1>
	{#if page.status >= 500}
		<p class="text-slate-600 dark:text-slate-300">
			Try again in a moment. If it keeps happening, check the server logs.
		</p>
	{/if}
	<a href={resolve('/(app)')} class="btn-primary">Back to tasks</a>
</main>
