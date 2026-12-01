<script lang="ts">
	import { enhance } from '$app/forms';
	import Field from '#lib/components/Field.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const values = $derived(form?.values ?? data.settings);
	const errors = $derived<Record<string, string | undefined>>(form?.errors ?? {});
	let submitting = $state(false);
</script>

<svelte:head><title>Settings · Task Away</title></svelte:head>

<div class="flex flex-col gap-6">
	<header>
		<h1 class="text-xl font-semibold">Household settings</h1>
	</header>

	{#if data.saved && !form}
		<p
			role="status"
			class="rounded-md bg-green-50 p-3 text-sm text-green-800 dark:bg-green-950 dark:text-green-200"
		>
			Settings saved.{#if data.moved}
				{data.moved === 1 ? '1 task' : `${data.moved} tasks`} without a due time still fall on the same
				date in the new time zone.{/if}
		</p>
	{/if}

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
		<Field label="Household name" name="name" value={values.name} error={errors.name} />
		<Field
			label="Time zone"
			name="timeZone"
			error={errors.timeZone}
			hint="Due dates and “today” follow this time zone. Tasks due on a date without a time stay on that date; tasks with a time keep the same moment."
		>
			{#snippet control({ id, describedBy })}
				<select {id} name="timeZone" class="input" aria-describedby={describedBy} required>
					{#each data.timeZones as zone (zone)}
						<option value={zone} selected={zone === values.timeZone}>{zone}</option>
					{/each}
				</select>
			{/snippet}
		</Field>
		<button class="btn-primary self-start" disabled={submitting}>
			{submitting ? 'Saving…' : 'Save settings'}
		</button>
	</form>
</div>
