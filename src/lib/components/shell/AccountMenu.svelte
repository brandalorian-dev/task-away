<script lang="ts">
	import { ACCESS_LEVEL_LABELS, type AccessLevelName } from '#lib/shared/access.ts';
	import { afterNavigate } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { initialOf } from '#lib/shared/text.ts';

	type Props = { displayName: string; accessLevel: AccessLevelName };
	let { displayName, accessLevel }: Props = $props();
	const initial = $derived(initialOf(displayName));

	let menu = $state<HTMLDetailsElement>();
	const close = () => {
		if (menu) menu.open = false;
	};
	// The shell layout persists across client-side navigation, so close the menu explicitly.
	afterNavigate(close);

	function onWindowClick(event: MouseEvent) {
		if (menu?.open && !menu.contains(event.target as Node)) close();
	}
	function onWindowKeydown(event: KeyboardEvent) {
		if (event.key === 'Escape' && menu?.open) {
			close();
			menu.querySelector('summary')?.focus();
		}
	}
</script>

<svelte:window onclick={onWindowClick} onkeydown={onWindowKeydown} />

<!-- <details> keeps the menu usable without JavaScript. -->
<details class="relative" bind:this={menu}>
	<summary
		class="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-md px-2 hover:bg-slate-100 dark:hover:bg-slate-800 [&::-webkit-details-marker]:hidden"
	>
		<!-- The name comes from text, not aria-label, so it always contains what sighted users see. -->
		<span
			class="flex size-8 items-center justify-center rounded-full bg-indigo-100 font-semibold text-indigo-800 dark:bg-indigo-900 dark:text-indigo-100"
			aria-hidden="true"
		>
			{initial}
		</span>
		<span class="sr-only">Account menu for</span>
		<span class="sr-only text-sm font-medium sm:not-sr-only">{displayName}</span>
	</summary>
	<div
		class="absolute right-0 z-40 mt-2 w-56 rounded-lg border border-slate-200 bg-white p-1 shadow-lg dark:border-slate-700 dark:bg-slate-900"
	>
		<p class="px-3 py-2 text-xs text-slate-500 dark:text-slate-400">
			Signed in as {displayName} ({ACCESS_LEVEL_LABELS[accessLevel]})
		</p>
		<a
			href={resolve('/account/password')}
			class="block rounded-md px-3 py-2 text-sm hover:bg-slate-100 dark:hover:bg-slate-800"
		>
			Change password
		</a>
		<form method="POST" action="/logout">
			<button
				class="block w-full rounded-md px-3 py-2 text-left text-sm hover:bg-slate-100 dark:hover:bg-slate-800"
			>
				Sign out
			</button>
		</form>
	</div>
</details>
