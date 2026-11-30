<script lang="ts">
	import type { Snippet } from 'svelte';

	type Props = {
		label: string;
		name: string;
		error?: string;
		hint?: string;
		/** Render a custom control instead of the default input; receives the control's id. */
		control?: Snippet<[{ id: string; describedBy: string | undefined }]>;
		type?: string;
		value?: string;
		autocomplete?: HTMLInputElement['autocomplete'];
		required?: boolean;
	};

	let {
		label,
		name,
		error,
		hint,
		control,
		type = 'text',
		value = '',
		autocomplete,
		required = true
	}: Props = $props();

	const id = $derived(`field-${name}`);
	const describedBy = $derived(
		[hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ') || undefined
	);
</script>

<div class="flex flex-col gap-1">
	<label for={id} class="text-sm font-medium text-slate-700 dark:text-slate-200">{label}</label>
	{#if control}
		{@render control({ id, describedBy })}
	{:else}
		<input
			{id}
			{name}
			{type}
			defaultValue={value}
			{autocomplete}
			{required}
			aria-invalid={error ? 'true' : undefined}
			aria-describedby={describedBy}
			class="input"
		/>
	{/if}
	{#if hint}<p id="{id}-hint" class="text-xs text-slate-500 dark:text-slate-400">{hint}</p>{/if}
	{#if error}<p id="{id}-error" class="text-sm text-red-700 dark:text-red-400">{error}</p>{/if}
</div>
