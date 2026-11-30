<script lang="ts">
	import { onMount } from 'svelte';
	import { enhance } from '$app/forms';
	import Field from '#lib/components/Field.svelte';
	import { isValidTimeZone, PASSWORD_MIN_LENGTH } from '#lib/shared/validation.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	let submitting = $state(false);
	const values = $derived(form?.values);
	const errors = $derived(form?.errors ?? {});

	// Server-rendered default is UTC (never the server's own zone). Once in the browser, switch to the
	// browser's zone, unless the user already submitted a choice.
	let timeZone = $state('UTC');
	let browserZone = $state<string>();
	$effect.pre(() => {
		if (values?.timeZone) timeZone = values.timeZone;
	});
	onMount(() => {
		const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
		if (zone && isValidTimeZone(zone)) {
			browserZone = zone;
			if (!values?.timeZone) timeZone = zone;
		}
	});
	const timeZones = $derived(
		browserZone && !data.timeZones.includes(browserZone)
			? [browserZone, ...data.timeZones]
			: data.timeZones
	);
</script>

<svelte:head><title>Set up Task Away</title></svelte:head>

<main class="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-6 p-6">
	<header>
		<h1 class="text-2xl font-semibold">Welcome to Task Away</h1>
		<p class="mt-1 text-slate-600 dark:text-slate-300">
			Set up your household and create the first parent account.
		</p>
	</header>

	<form
		method="POST"
		class="card flex flex-col gap-4"
		use:enhance={() => {
			submitting = true;
			return async ({ update }) => {
				await update({ reset: false });
				submitting = false;
			};
		}}
	>
		<fieldset class="flex flex-col gap-4">
			<legend class="mb-2 font-medium">Household</legend>
			<Field
				label="Household name"
				name="householdName"
				value={values?.householdName}
				error={errors.householdName}
			/>
			<Field
				label="Time zone"
				name="timeZone"
				error={errors.timeZone}
				hint="Used for due dates and reminders."
			>
				{#snippet control({ id, describedBy })}
					<select
						{id}
						name="timeZone"
						class="input"
						aria-describedby={describedBy}
						required
						bind:value={timeZone}
					>
						{#each timeZones as zone (zone)}
							<option value={zone}>{zone}</option>
						{/each}
					</select>
				{/snippet}
			</Field>
		</fieldset>

		<fieldset class="flex flex-col gap-4">
			<legend class="mb-2 font-medium">Your parent account</legend>
			<Field
				label="Display name"
				name="displayName"
				value={values?.displayName}
				error={errors.displayName}
				autocomplete="name"
			/>
			<Field
				label="Username"
				name="username"
				value={values?.username}
				error={errors.username}
				autocomplete="username"
				hint="Letters, numbers, dot, dash, or underscore."
			/>
			<Field
				label="Password"
				name="password"
				type="password"
				error={errors.password}
				autocomplete="new-password"
				hint="At least {PASSWORD_MIN_LENGTH} characters."
			/>
			<Field
				label="Confirm password"
				name="confirmPassword"
				type="password"
				error={errors.confirmPassword}
				autocomplete="new-password"
			/>
		</fieldset>

		<button class="btn-primary" disabled={submitting}>
			{submitting ? 'Setting up…' : 'Create household'}
		</button>
	</form>
</main>
