<script lang="ts">
	import type { Snippet } from 'svelte';

	type Props = { label: string; onclose: () => void; children: Snippet };
	let { label, onclose, children }: Props = $props();

	let dialog = $state<HTMLDialogElement>();
	// showModal() gives us the focus trap, Escape to close, and returning focus on close.
	$effect(() => {
		if (dialog && !dialog.open) dialog.showModal();
	});
</script>

<dialog
	bind:this={dialog}
	aria-label={label}
	{onclose}
	onclick={(e) => {
		if (e.target === dialog) dialog?.close(); // click on the backdrop
	}}
	class="m-0 ml-auto h-dvh max-h-none w-full max-w-lg overflow-y-auto bg-slate-50 p-0 text-slate-900 shadow-xl backdrop:bg-slate-900/40 sm:max-w-xl dark:bg-slate-950 dark:text-slate-100"
>
	<div class="flex justify-end p-2">
		<button type="button" class="btn-secondary" aria-label="Close" onclick={() => dialog?.close()}>
			✕
		</button>
	</div>
	<div class="px-4 pb-8">
		{@render children()}
	</div>
</dialog>
