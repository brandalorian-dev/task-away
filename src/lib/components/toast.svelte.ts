/**
 * Minimal toast queue (client-side). Used for confirmations and the Undo action (M1-D2).
 * Rendered by <Toaster />, which lives in the app shell.
 */
export type ToastAction = { label: string; run: () => void | Promise<void> };
export type Toast = { id: number; message: string; action?: ToastAction };

const DEFAULT_DURATION_MS = 6000;

let nextId = 1;
export const toasts = $state<Toast[]>([]);
// Plain object, not a Map: timers are bookkeeping, not reactive state.
const timers: Record<number, ReturnType<typeof setTimeout>> = {};

export function dismissToast(id: number): void {
	clearTimeout(timers[id]);
	delete timers[id];
	const index = toasts.findIndex((t) => t.id === id);
	if (index !== -1) toasts.splice(index, 1);
}

/** Runs a toast's action; if it fails, tells the user instead of failing silently. */
export async function runToastAction(id: number, action: ToastAction): Promise<void> {
	dismissToast(id);
	try {
		await action.run();
	} catch (error) {
		console.error('Toast action failed', error);
		toast(`Couldn’t ${action.label.toLowerCase()}. Check your connection and try again.`);
	}
}

export function toast(
	message: string,
	options: { action?: ToastAction; durationMs?: number } = {}
): number {
	const id = nextId++;
	toasts.push({ id, message, action: options.action });
	timers[id] = setTimeout(() => dismissToast(id), options.durationMs ?? DEFAULT_DURATION_MS);
	return id;
}
