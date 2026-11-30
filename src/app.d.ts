// See https://svelte.dev/docs/kit/types#app.d.ts
import type { SessionUser } from '#lib/server/auth/session.ts';
import type { Session } from '#lib/server/db/schema.ts';
import type { TaskPageData } from '#lib/components/tasks/types.ts';

declare global {
	namespace App {
		interface Locals {
			user: SessionUser | null;
			session: Session | null;
		}
		// interface Error {}
		// interface PageData {}
		interface PageState {
			/** Task shown in the list's drawer (shallow routing). */
			taskDrawer?: TaskPageData;
			/** The list's query string when the drawer opened. */
			listSearch?: string;
		}
		// interface Platform {}
	}
}

export {};
