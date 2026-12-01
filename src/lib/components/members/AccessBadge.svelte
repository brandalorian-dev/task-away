<script lang="ts">
	import { ACCESS_LEVEL_LABELS, type AccessLevelName } from '#lib/shared/access.ts';

	let { level }: { level: AccessLevelName } = $props();
	const STYLES: Record<AccessLevelName, string> = {
		admin: 'bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-200',
		member: 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-200',
		supervised: 'bg-teal-100 text-teal-800 dark:bg-teal-950 dark:text-teal-200'
	};
</script>

<span class="shrink-0 rounded-full px-2 py-0.5 text-xs font-medium {STYLES[level]}">
	{ACCESS_LEVEL_LABELS[level]}
</span>
