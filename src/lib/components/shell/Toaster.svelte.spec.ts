import { afterEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import Toaster from './Toaster.svelte';
import { dismissToast, toast, toasts } from '#lib/components/toast.svelte.ts';

afterEach(() => {
	for (const t of [...toasts]) dismissToast(t.id);
	vi.useRealTimers();
});

describe('Toaster', () => {
	it('shows a toast and runs its action once, dismissing it', async () => {
		const undo = vi.fn();
		await render(Toaster);
		toast('Task deleted', { action: { label: 'Undo', run: undo } });

		await expect.element(page.getByRole('status').getByText('Task deleted')).toBeInTheDocument();
		await page.getByRole('button', { name: 'Undo' }).click();
		expect(undo).toHaveBeenCalledOnce();
		await expect.element(page.getByRole('status')).not.toBeInTheDocument();
	});

	it('dismisses toasts automatically after their duration', async () => {
		vi.useFakeTimers();
		await render(Toaster);
		toast('Saved', { durationMs: 1000 });
		await expect.element(page.getByText('Saved')).toBeInTheDocument();
		vi.advanceTimersByTime(1000);
		await expect.element(page.getByText('Saved')).not.toBeInTheDocument();
	});

	it('tells the user when an action fails instead of failing silently', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		await render(Toaster);
		toast('Task deleted', {
			action: {
				label: 'Undo',
				run: () => Promise.reject(new Error('offline'))
			}
		});
		await page.getByRole('button', { name: 'Undo' }).click();
		await expect
			.element(page.getByText('Couldn’t undo. Check your connection and try again.'))
			.toBeInTheDocument();
	});
});
