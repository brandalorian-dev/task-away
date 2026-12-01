<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import AccessBadge from '#lib/components/members/AccessBadge.svelte';
	import AccessFields from '#lib/components/members/AccessFields.svelte';
	import { asAccessLevel } from '#lib/shared/access.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const m = $derived(data.member);
	const errors = $derived<Record<string, string | undefined>>(form?.errors ?? {});
	const selected = $derived(form?.values?.overseerIds ?? m.overseenBy.map((o) => o.id));

	// The submitted level after a failed save, otherwise the member's current one. A writable
	// derived: the radios can change it, and new data resets it. Unlike an effect it is computed on
	// the server too, so without JavaScript the right radio is checked (a wrong default would be
	// saved as a change).
	let level = $derived(asAccessLevel(form?.values?.accessLevel) ?? data.member.accessLevel);
	let submitting = $state(false);
</script>

<svelte:head><title>{m.displayName} · Household members · Task Away</title></svelte:head>

<p class="mb-4">
	<a
		href={resolve('/(app)/members')}
		class="text-sm text-indigo-700 underline dark:text-indigo-300"
	>
		← Household members
	</a>
</p>

<header class="mb-4 flex items-center gap-3">
	<h1 class="text-xl font-semibold">{m.displayName}</h1>
	<AccessBadge level={m.accessLevel} />
</header>
<p class="mb-6 text-sm text-slate-500 dark:text-slate-400">
	@{m.username} · signs in with a {m.credentialKind === 'pin' ? 'PIN' : 'password'}
</p>

<form
	method="POST"
	class="card flex flex-col gap-4"
	use:enhance={() => {
		submitting = true;
		return async ({ update }) => {
			try {
				await update({ reset: false });
			} finally {
				submitting = false;
			}
		};
	}}
>
	<AccessFields
		bind:level
		overseers={data.overseers}
		selectedOverseers={selected}
		keptOverseers={data.keptOverseers}
		{errors}
	/>
	{#if level !== 'supervised' && m.credentialKind === 'pin'}
		<p class="text-sm text-amber-800 dark:text-amber-200">
			{m.displayName} signs in with a PIN. That keeps working; a password can be set when credential resets
			arrive.
		</p>
	{/if}
	<button class="btn-primary self-start" disabled={submitting}>
		{submitting ? 'Saving…' : 'Save changes'}
	</button>
</form>
