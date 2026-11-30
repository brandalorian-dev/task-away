<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import Field from '#lib/components/Field.svelte';
	import { PASSWORD_MIN_LENGTH } from '#lib/shared/validation.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let submitting = $state(false);
	const errors = $derived(form?.errors ?? {});
</script>

<svelte:head><title>Change password · Task Away</title></svelte:head>

<main class="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-6 p-6">
	<header>
		<h1 class="text-2xl font-semibold">Change your password</h1>
		{#if data.required}
			<p class="mt-1 text-slate-600 dark:text-slate-300">
				Your password was reset. Choose a new one to continue.
			</p>
		{/if}
	</header>

	<form
		method="POST"
		class="card flex flex-col gap-4"
		use:enhance={() => {
			submitting = true;
			return async ({ update }) => {
				await update();
				submitting = false;
			};
		}}
	>
		<Field
			label="Current password"
			name="currentPassword"
			type="password"
			error={errors.currentPassword}
			autocomplete="current-password"
		/>
		<Field
			label="New password"
			name="newPassword"
			type="password"
			error={errors.newPassword}
			autocomplete="new-password"
			hint="At least {PASSWORD_MIN_LENGTH} characters."
		/>
		<Field
			label="Confirm new password"
			name="confirmPassword"
			type="password"
			error={errors.confirmPassword}
			autocomplete="new-password"
		/>
		<button class="btn-primary" disabled={submitting}>
			{submitting ? 'Saving…' : 'Change password'}
		</button>
	</form>

	{#if data.required}
		<form method="POST" action="/logout" class="text-center">
			<button class="text-sm text-slate-500 underline dark:text-slate-400">Sign out instead</button>
		</form>
	{:else}
		<a
			href={resolve('/(app)')}
			class="text-center text-sm text-slate-500 underline dark:text-slate-400"
		>
			Cancel
		</a>
	{/if}
</main>
