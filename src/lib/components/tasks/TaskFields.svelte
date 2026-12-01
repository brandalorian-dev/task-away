<script lang="ts">
	import Field from '#lib/components/Field.svelte';

	type Option = { id: string; name: string };
	type Props = {
		mode: 'create' | 'edit';
		/** Current values (from the task, or from a failed submission). */
		values: Record<string, string | undefined>;
		errors: Record<string, string | undefined>;
		/** Which groups of fields the viewer may change. */
		editable: { details: boolean; status: boolean; category: boolean; assignment: boolean };
		options: {
			members: { id: string; displayName: string }[];
			categories: Option[];
			statuses: Option[];
		};
		/** Shown instead of inputs when details aren't editable. */
		readOnly?: { name: string; description: string; dueLabel: string };
	};
	let { mode, values, errors, editable, options, readOnly }: Props = $props();

	const v = (key: string) => values[key] ?? '';
</script>

{#if editable.details}
	<Field label="Name" name="name" value={v('name')} error={errors.name} />
	<Field label="Details" name="description" error={errors.description} required={false}>
		{#snippet control({ id, describedBy })}
			<textarea
				{id}
				name="description"
				rows="3"
				class="input"
				aria-describedby={describedBy}
				aria-invalid={errors.description ? 'true' : undefined}
				defaultValue={v('description')}></textarea>
		{/snippet}
	</Field>
	<div class="grid grid-cols-2 gap-3">
		<Field label="Due date" name="dueDate" error={errors.dueDate} required={false}>
			{#snippet control({ id, describedBy })}
				<input
					{id}
					type="date"
					name="dueDate"
					class="input"
					aria-describedby={describedBy}
					aria-invalid={errors.dueDate ? 'true' : undefined}
					defaultValue={v('dueDate')}
				/>
			{/snippet}
		</Field>
		<Field
			label="Time (optional)"
			name="dueTime"
			error={errors.dueTime}
			required={false}
			hint="Without a time, it's due by the end of the day."
		>
			{#snippet control({ id, describedBy })}
				<input
					{id}
					type="time"
					name="dueTime"
					class="input"
					aria-describedby={describedBy}
					aria-invalid={errors.dueTime ? 'true' : undefined}
					defaultValue={v('dueTime')}
				/>
			{/snippet}
		</Field>
	</div>
{:else if readOnly}
	<dl class="flex flex-col gap-3">
		{#if readOnly.description}
			<div>
				<dt class="text-sm font-medium text-slate-500 dark:text-slate-400">Details</dt>
				<dd class="whitespace-pre-line">{readOnly.description}</dd>
			</div>
		{/if}
		<div>
			<dt class="text-sm font-medium text-slate-500 dark:text-slate-400">Due</dt>
			<dd>{readOnly.dueLabel || 'No due date'}</dd>
		</div>
	</dl>
	<p class="text-sm text-slate-500 dark:text-slate-400">
		Only a parent can change the name, details, or due date of this task.
	</p>
{/if}

{#if mode === 'edit' && editable.status}
	<Field label="Status" name="statusId" error={errors.statusId}>
		{#snippet control({ id, describedBy })}
			<select {id} name="statusId" class="input" aria-describedby={describedBy}>
				{#each options.statuses as s (s.id)}
					<option value={s.id} selected={s.id === v('statusId')}>{s.name}</option>
				{/each}
			</select>
		{/snippet}
	</Field>
{/if}

{#if editable.assignment && options.members.length > 1}
	<Field label="Assigned to" name="assigneeId" error={errors.assigneeId}>
		{#snippet control({ id, describedBy })}
			<select {id} name="assigneeId" class="input" aria-describedby={describedBy}>
				<!-- Never let the browser fall back to the first option: that would quietly reassign the
				     task on any save. Pages also add the current assignee by name when they can. -->
				{#if v('assigneeId') && !options.members.some((m) => m.id === v('assigneeId'))}
					<option value={v('assigneeId')} selected>Current assignee</option>
				{/if}
				{#each options.members as m (m.id)}
					<option value={m.id} selected={m.id === v('assigneeId')}>{m.displayName}</option>
				{/each}
			</select>
		{/snippet}
	</Field>
{/if}

{#if editable.category}
	<div class="grid gap-3 sm:grid-cols-2">
		<Field label="Category" name="categoryId" error={errors.categoryId} required={false}>
			{#snippet control({ id, describedBy })}
				<select {id} name="categoryId" class="input" aria-describedby={describedBy}>
					<option value="" selected={!v('categoryId')}>None</option>
					<!-- As with the assignee: never fall back to "None" for a category the options lack
					     (e.g. archived), or any save would quietly remove it. -->
					{#if v('categoryId') && !options.categories.some((c) => c.id === v('categoryId'))}
						<option value={v('categoryId')} selected>Current category</option>
					{/if}
					{#each options.categories as c (c.id)}
						<option value={c.id} selected={c.id === v('categoryId')}>{c.name}</option>
					{/each}
				</select>
			{/snippet}
		</Field>
		<Field
			label="Or a new category"
			name="newCategoryName"
			value={v('newCategoryName')}
			error={errors.newCategoryName}
			required={false}
			hint="Type a name to create it."
		/>
	</div>
{/if}
