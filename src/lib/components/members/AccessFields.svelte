<script lang="ts">
	import { onMount } from 'svelte';
	import {
		ACCESS_LEVELS,
		ACCESS_LEVEL_DESCRIPTIONS,
		ACCESS_LEVEL_LABELS,
		type AccessLevelName
	} from '#lib/shared/access.ts';

	type Props = {
		/** The chosen level; bound so the parent form can react (e.g. PIN only when Supervised). */
		level: AccessLevelName;
		/** Member accounts that can oversee this person (M1-D14). */
		overseers: { id: string; displayName: string }[];
		selectedOverseers: string[];
		/** Overseers that can't be changed here (inactive accounts); their links are kept. */
		keptOverseers?: { id: string; displayName: string }[];
		errors: Record<string, string | undefined>;
	};
	let {
		level = $bindable(),
		overseers,
		selectedOverseers,
		keptOverseers = [],
		errors
	}: Props = $props();

	// Without JavaScript the radios can't hide anything, so every section is shown and the server
	// ignores overseers for Admins. Once hydrated, the section is hidden (not removed) for Admins,
	// so ticks survive switching to Admin and back.
	let hydrated = $state(false);
	onMount(() => {
		hydrated = true;
	});
</script>

<fieldset
	class="flex flex-col gap-2"
	aria-describedby={errors.accessLevel ? 'access-error' : undefined}
>
	<legend class="text-sm font-medium text-slate-700 dark:text-slate-200">Access level</legend>
	{#each ACCESS_LEVELS as option (option)}
		<label class="flex items-start gap-2">
			<input type="radio" name="accessLevel" value={option} bind:group={level} class="mt-1" />
			<span>
				<span class="font-medium">{ACCESS_LEVEL_LABELS[option]}</span>
				<span class="block text-sm text-slate-500 dark:text-slate-400">
					{ACCESS_LEVEL_DESCRIPTIONS[option]}
				</span>
			</span>
		</label>
	{/each}
	{#if errors.accessLevel}
		<p id="access-error" class="text-sm text-red-700 dark:text-red-400">{errors.accessLevel}</p>
	{/if}
</fieldset>

<fieldset class="flex flex-col gap-2" hidden={hydrated && level === 'admin'}>
	<legend class="text-sm font-medium text-slate-700 dark:text-slate-200">Overseen by</legend>
	<p class="text-sm text-slate-500 dark:text-slate-400">
		Admins always oversee everyone. Pick any Members who should also see and manage this person's
		tasks.{#if !hydrated}
			(Ignored for Admins.){/if}
	</p>
	{#if overseers.length === 0}
		<p class="text-sm text-slate-500 italic dark:text-slate-400">No Member accounts yet.</p>
	{:else}
		{#each overseers as o (o.id)}
			<label class="flex items-center gap-2">
				<input
					type="checkbox"
					name="overseerIds"
					value={o.id}
					defaultChecked={selectedOverseers.includes(o.id)}
				/>
				{o.displayName}
			</label>
		{/each}
	{/if}
	{#if keptOverseers.length > 0}
		<p class="text-sm text-slate-500 dark:text-slate-400">
			Also overseen by {keptOverseers.map((o) => o.displayName).join(', ')} (inactive; kept unless this
			person becomes an Admin).
		</p>
	{/if}
	{#if errors.overseerIds}
		<p class="text-sm text-red-700 dark:text-red-400">{errors.overseerIds}</p>
	{/if}
</fieldset>
