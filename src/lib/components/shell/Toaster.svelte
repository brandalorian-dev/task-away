<script lang="ts">
	import { dismissToast, toasts } from '#lib/components/toast.svelte.ts';
</script>

<!-- Sits above the bottom nav on phones. -->
<section
	aria-label="Notifications"
	class="pointer-events-none fixed inset-x-0 bottom-20 z-50 flex flex-col items-center gap-2 px-4 sm:bottom-6"
>
	{#each toasts as t (t.id)}
		<div
			role="status"
			class="pointer-events-auto flex w-full max-w-md items-center gap-3 rounded-lg bg-slate-900 px-4 py-3 text-sm text-white shadow-lg dark:bg-slate-100 dark:text-slate-900"
		>
			<p class="flex-1">{t.message}</p>
			{#if t.action}
				{@const action = t.action}
				<button
					type="button"
					class="font-semibold text-indigo-300 underline-offset-2 hover:underline dark:text-indigo-700"
					onclick={async () => {
						dismissToast(t.id);
						await action.run();
					}}
				>
					{action.label}
				</button>
			{/if}
			<button
				type="button"
				class="rounded p-1 opacity-70 hover:opacity-100"
				aria-label="Dismiss"
				onclick={() => dismissToast(t.id)}
			>
				✕
			</button>
		</div>
	{/each}
</section>
