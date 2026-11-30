<script lang="ts">
	import { page } from '$app/state';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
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
<h1 class="text-xl font-semibold">Hi, {data.user.displayName}</h1>
<p class="mt-2 text-slate-600 dark:text-slate-300">
	Signed in as a {data.user.role}. The task list arrives in M1.6.
</p>
