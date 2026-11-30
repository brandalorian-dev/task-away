import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import Field from './Field.svelte';

describe('Field', () => {
	it('labels the input and links hint and error for screen readers', async () => {
		await render(Field, {
			label: 'Username',
			name: 'username',
			hint: 'Lowercase only',
			error: 'Taken'
		});

		const input = page.getByLabelText('Username');
		await expect.element(input).toHaveAttribute('aria-invalid', 'true');
		await expect
			.element(input)
			.toHaveAttribute('aria-describedby', 'field-username-hint field-username-error');
		await expect.element(page.getByText('Taken')).toBeInTheDocument();
	});

	it('omits aria attributes when there is no hint or error', async () => {
		await render(Field, { label: 'Name', name: 'name' });

		const input = page.getByLabelText('Name');
		await expect.element(input).not.toHaveAttribute('aria-invalid');
		await expect.element(input).not.toHaveAttribute('aria-describedby');
	});
});
