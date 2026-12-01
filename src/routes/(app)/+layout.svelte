<script lang="ts">
	import { page } from '$app/state';
	import AccountMenu from '#lib/components/shell/AccountMenu.svelte';
	import NavIcon from '#lib/components/shell/NavIcon.svelte';
	import Toaster from '#lib/components/shell/Toaster.svelte';
	import type { LayoutProps } from './$types';

	let { data, children }: LayoutProps = $props();

	/** Exact match, or a sub-page of the item ('/family/x' for '/family', not '/family-settings'). */
	const isCurrent = (href: string) => {
		const path = page.url.pathname;
		return href === '/' ? path === '/' : path === href || path.startsWith(`${href}/`);
	};
	const showNav = $derived(data.nav.length > 1);
</script>

<a
	href="#main"
	class="sr-only z-50 rounded-md bg-white px-3 py-2 focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
>
	Skip to content
</a>

<!-- Nav hrefs are app paths from the server nav config (src/lib/server/nav.ts). -->
<!-- eslint-disable svelte/no-navigation-without-resolve -->
<header
	class="sticky top-0 z-30 border-b border-slate-200 bg-white/90 backdrop-blur dark:border-slate-800 dark:bg-slate-950/90"
>
	<div class="mx-auto flex max-w-3xl items-center gap-4 px-4 py-2">
		<p class="font-semibold">{data.household.name}</p>
		{#if showNav}
			<nav aria-label="Main" class="hidden flex-1 sm:block">
				<ul class="flex gap-1">
					{#each data.nav as item (item.href)}
						<li>
							<a
								href={item.href}
								aria-current={isCurrent(item.href) ? 'page' : undefined}
								class="flex min-h-11 items-center gap-2 rounded-md px-3 text-sm font-medium text-slate-600 hover:bg-slate-100 aria-[current=page]:bg-indigo-50 aria-[current=page]:text-indigo-700 dark:text-slate-300 dark:hover:bg-slate-800 dark:aria-[current=page]:bg-indigo-950 dark:aria-[current=page]:text-indigo-200"
							>
								<NavIcon name={item.icon} />{item.label}
							</a>
						</li>
					{/each}
				</ul>
			</nav>
		{:else}
			<div class="flex-1"></div>
		{/if}
		<AccountMenu displayName={data.user.displayName} accessLevel={data.user.accessLevel} />
	</div>
</header>

<main id="main" class="mx-auto max-w-3xl px-4 py-6" class:pb-24={showNav}>
	{@render children()}
</main>

{#if showNav}
	<nav
		aria-label="Main"
		class="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] sm:hidden dark:border-slate-800 dark:bg-slate-950"
	>
		<ul class="flex">
			{#each data.nav as item (item.href)}
				<li class="flex-1">
					<a
						href={item.href}
						aria-current={isCurrent(item.href) ? 'page' : undefined}
						class="flex min-h-14 flex-col items-center justify-center gap-0.5 text-xs text-slate-500 aria-[current=page]:text-indigo-700 dark:text-slate-400 dark:aria-[current=page]:text-indigo-300"
					>
						<NavIcon name={item.icon} />{item.label}
					</a>
				</li>
			{/each}
		</ul>
	</nav>
{/if}

<!-- eslint-enable svelte/no-navigation-without-resolve -->

<Toaster />
