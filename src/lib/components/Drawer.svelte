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
		// Close on backdrop clicks only. Those target the dialog too, as do clicks on its own
		// empty space, so check whether the pointer was outside the panel. Keyboard "clicks"
		// (Enter/Space on a button) report 0,0 and never target the dialog itself.
		if (e.target !== dialog || !dialog) return;
		const r = dialog.getBoundingClientRect();
		const inside =
			e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
		if (!inside) dialog.close();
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
