<script lang="ts">
	import { enhance } from '$app/forms';
	import Field from '#lib/components/Field.svelte';
	import { initialOf } from '#lib/shared/text.ts';
	import { PASSWORD_MIN_LENGTH, PIN_MAX_LENGTH } from '#lib/shared/validation.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	let submitting = $state(false);
	const errors = $derived(form?.errors ?? {});
	const values = $derived(form?.values);
	// Interactive defaults; without JavaScript every option is shown and the server decides.
	let role = $state<'parent' | 'child'>('child');
	let credentialKind = $state<'password' | 'pin'>('pin');
	$effect.pre(() => {
		if (values?.role === 'parent' || values?.role === 'child') role = values.role;
		// Parents always submit 'password' (hidden input), so only a child's choice is worth restoring.
		if (
			values?.role === 'child' &&
			(values.credentialKind === 'password' || values.credentialKind === 'pin')
		) {
			credentialKind = values.credentialKind;
		}
	});
	const usesPin = $derived(role === 'child' && credentialKind === 'pin');
	const secretLabel = $derived(usesPin ? 'PIN' : 'Password');
	let formOpen = $state(false);
	$effect.pre(() => {
		if (form?.errors) formOpen = true;
	});
</script>

<svelte:head><title>Family · Task Away</title></svelte:head>

<div class="flex flex-col gap-6">
	<header class="flex items-center justify-between gap-4">
		<h1 class="text-xl font-semibold">Family</h1>
	</header>

	{#if form?.added}
		<p
			role="status"
			class="rounded-md bg-green-50 p-3 text-sm text-green-800 dark:bg-green-950 dark:text-green-200"
		>
			Added {form.added}. They can sign in now.
		</p>
	{/if}

	<ul class="card divide-y divide-slate-200 p-0 dark:divide-slate-800" aria-label="Family members">
		{#each data.members as m (m.id)}
			<li class="flex items-center gap-3 px-5 py-3">
				<span
					class="flex size-10 shrink-0 items-center justify-center rounded-full bg-indigo-100 font-semibold text-indigo-800 dark:bg-indigo-900 dark:text-indigo-100"
					aria-hidden="true"
				>
					{initialOf(m.displayName)}
				</span>
				<div class="min-w-0 flex-1">
					<p class="truncate font-medium">{m.displayName}</p>
					<p class="truncate text-sm text-slate-500 dark:text-slate-400">
						@{m.username} · signs in with a {m.credentialKind === 'pin' ? 'PIN' : 'password'}
					</p>
				</div>
				<span
					class="rounded-full px-2 py-0.5 text-xs font-medium {m.role === 'parent'
						? 'bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-200'
						: 'bg-teal-100 text-teal-800 dark:bg-teal-950 dark:text-teal-200'}"
				>
					{m.role === 'parent' ? 'Parent' : 'Child'}
				</span>
			</li>
		{/each}
	</ul>

	<details class="card" bind:open={formOpen}>
		<summary class="cursor-pointer font-medium">Add a family member</summary>
		<form
			method="POST"
			action="?/add"
			class="mt-4 flex flex-col gap-4"
			use:enhance={() => {
				submitting = true;
				return async ({ result, update }) => {
					await update({ reset: result.type === 'success' });
					if (result.type === 'success') {
						// form.reset() clears bound radio groups; restore the defaults for the next add.
						role = 'child';
						credentialKind = 'pin';
						formOpen = false;
					}
					submitting = false;
				};
			}}
		>
			<Field
				label="Display name"
				name="displayName"
				value={values?.displayName}
				error={errors.displayName}
			/>
			<Field
				label="Username"
				name="username"
				value={values?.username}
				error={errors.username}
				hint="What they type to sign in. Letters, numbers, dot, dash, or underscore."
			/>

			<fieldset class="flex flex-col gap-2">
				<legend class="text-sm font-medium text-slate-700 dark:text-slate-200">Role</legend>
				<div class="flex gap-4">
					<label class="flex items-center gap-2">
						<input type="radio" name="role" value="child" bind:group={role} /> Child
					</label>
					<label class="flex items-center gap-2">
						<input type="radio" name="role" value="parent" bind:group={role} /> Parent
					</label>
				</div>
				{#if errors.role}<p class="text-sm text-red-700 dark:text-red-400">{errors.role}</p>{/if}
			</fieldset>

			{#if role === 'child'}
				<fieldset class="flex flex-col gap-2">
					<legend class="text-sm font-medium text-slate-700 dark:text-slate-200">
						Signs in with
					</legend>
					<div class="flex gap-4">
						<label class="flex items-center gap-2">
							<input type="radio" name="credentialKind" value="pin" bind:group={credentialKind} />
							PIN
						</label>
						<label class="flex items-center gap-2">
							<input
								type="radio"
								name="credentialKind"
								value="password"
								bind:group={credentialKind}
							/> Password
						</label>
					</div>
					{#if errors.credentialKind}
						<p class="text-sm text-red-700 dark:text-red-400">{errors.credentialKind}</p>
					{/if}
				</fieldset>
			{:else}
				<input type="hidden" name="credentialKind" value="password" />
			{/if}

			<Field
				label={secretLabel}
				name="secret"
				type="password"
				error={errors.secret}
				autocomplete="new-password"
				hint={usesPin
					? `${data.pinMinLength}–${PIN_MAX_LENGTH} digits.`
					: `At least ${PASSWORD_MIN_LENGTH} characters. Parents always use a password.`}
			/>
			<Field
				label="Confirm {secretLabel.toLowerCase()}"
				name="confirmSecret"
				type="password"
				error={errors.confirmSecret}
				autocomplete="new-password"
			/>

			<button class="btn-primary self-start" disabled={submitting}>
				{submitting ? 'Adding…' : 'Add member'}
			</button>
		</form>
	</details>
</div>
