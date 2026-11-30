<script lang="ts">
	import { enhance } from '$app/forms';
	import Field from '#lib/components/Field.svelte';
	import type { PageProps } from './$types';

	let { form }: PageProps = $props();
	let submitting = $state(false);
</script>

<svelte:head><title>Sign in · Task Away</title></svelte:head>

<main class="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-6 p-6">
	<h1 class="text-2xl font-semibold">Sign in to Task Away</h1>

	<form
		method="POST"
		class="card flex flex-col gap-4"
		use:enhance={() => {
			submitting = true;
			return async ({ formElement, update }) => {
				// Keep the username after a failed attempt; clear only the password.
				await update({ reset: false });
				const password = formElement.elements.namedItem('password');
				if (password instanceof HTMLInputElement) password.value = '';
				submitting = false;
			};
		}}
	>
		{#if form?.error}
			<p
				role="alert"
				class="rounded-md bg-red-50 p-3 text-sm text-red-800 dark:bg-red-950 dark:text-red-200"
			>
				{form.error}
			</p>
		{/if}
		<Field label="Username" name="username" value={form?.username} autocomplete="username" />
		<Field
			label="Password or PIN"
			name="password"
			type="password"
			autocomplete="current-password"
		/>
		<button class="btn-primary" disabled={submitting}>
			{submitting ? 'Signing in…' : 'Sign in'}
		</button>
	</form>

	<p class="text-center text-sm text-slate-500 dark:text-slate-400">
		Forgot your password? Ask a parent to reset it.
	</p>
</main>
