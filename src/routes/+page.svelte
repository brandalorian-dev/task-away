<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head><title>{data.household.name} · Task Away</title></svelte:head>

<header class="border-b border-slate-200 dark:border-slate-800">
	<div class="mx-auto flex max-w-3xl items-center justify-between gap-4 p-4">
		<p class="font-semibold">{data.household.name}</p>
		<div class="flex items-center gap-2">
			<a href={resolve('/account/password')} class="btn-secondary">Change password</a>
			<form method="POST" action="/logout">
				<button class="btn-secondary">Sign out</button>
			</form>
		</div>
	</div>
</header>

<main class="mx-auto max-w-3xl p-4">
	{#if page.url.searchParams.has('passwordChanged')}
		<p
			role="status"
			class="mb-4 rounded-md bg-green-50 p-3 text-sm text-green-800 dark:bg-green-950 dark:text-green-200"
		>
			Password changed. Other devices have been signed out.
		</p>
	{/if}
	<h1 class="text-xl font-semibold">Hi, {data.user?.displayName}</h1>
	<p class="mt-2 text-slate-600 dark:text-slate-300">
		Signed in as a {data.user?.role}. Tasks arrive in milestone M1.
	</p>
</main>
