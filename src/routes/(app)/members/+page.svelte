<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import Field from '#lib/components/Field.svelte';
	import AccessBadge from '#lib/components/members/AccessBadge.svelte';
	import AccessFields from '#lib/components/members/AccessFields.svelte';
	import { asAccessLevel } from '#lib/shared/access.ts';
	import { initialOf } from '#lib/shared/text.ts';
	import { PASSWORD_MIN_LENGTH, PIN_MAX_LENGTH } from '#lib/shared/validation.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	let submitting = $state(false);
	const errors = $derived(form?.errors ?? {});
	const values = $derived(form?.values);
	// Defaults (Supervised, PIN), or what was submitted after a failed post. Set from the data up
	// front as well as in the effect, because effects don't run on the server (no JavaScript).
	const submittedLevel = () => asAccessLevel(form?.values?.accessLevel) ?? 'supervised';
	// Others always submit 'password' (hidden input), so only a Supervised choice is worth restoring.
	const submittedKind = () =>
		form?.values?.accessLevel === 'supervised' && form.values.credentialKind === 'password'
			? 'password'
			: 'pin';
	let level = $state(submittedLevel());
	let credentialKind = $state<'password' | 'pin'>(submittedKind());
	$effect.pre(() => {
		if (form?.values) {
			level = submittedLevel();
			credentialKind = submittedKind();
		}
	});
	const usesPin = $derived(level === 'supervised' && credentialKind === 'pin');
	const secretLabel = $derived(usesPin ? 'PIN' : 'Password');
	let formOpen = $state(false);
	$effect.pre(() => {
		if (form?.errors) formOpen = true;
	});
</script>

<svelte:head><title>Household members · Task Away</title></svelte:head>

<div class="flex flex-col gap-6">
	<header class="flex items-center justify-between gap-4">
		<h1 class="text-xl font-semibold">Household members</h1>
	</header>

	{#if data.saved}
		<p
			role="status"
			class="rounded-md bg-green-50 p-3 text-sm text-green-800 dark:bg-green-950 dark:text-green-200"
		>
			Saved changes for {data.saved}.
		</p>
	{/if}

	{#if form?.added}
		<p
			role="status"
			class="rounded-md bg-green-50 p-3 text-sm text-green-800 dark:bg-green-950 dark:text-green-200"
		>
			Added {form.added}. They can sign in now.
		</p>
	{/if}

	<ul
		class="card divide-y divide-slate-200 p-0 dark:divide-slate-800"
		aria-label="Household members"
	>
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
					{#if m.overseenBy.length > 0}
						<p class="truncate text-sm text-slate-500 dark:text-slate-400">
							Overseen by {m.overseenBy.map((o) => o.displayName).join(', ')}
						</p>
					{/if}
				</div>
				<AccessBadge level={m.accessLevel} />
				<a
					href={resolve('/(app)/members/[id]', { id: m.id })}
					class="text-sm text-indigo-700 underline dark:text-indigo-300"
					aria-label="Edit {m.displayName}"
				>
					Edit
				</a>
			</li>
		{/each}
	</ul>

	<details class="card" bind:open={formOpen}>
		<summary class="cursor-pointer font-medium">Add a member</summary>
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
						level = 'supervised';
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

			<AccessFields
				bind:level
				overseers={data.overseers}
				selectedOverseers={values?.overseerIds ?? []}
				{errors}
			/>

			{#if level === 'supervised'}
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
					: `At least ${PASSWORD_MIN_LENGTH} characters. Only Supervised accounts can use a PIN.`}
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
