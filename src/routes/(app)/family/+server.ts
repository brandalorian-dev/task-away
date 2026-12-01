import { redirect } from '@sveltejs/kit';
import type { RequestHandler } from './$types';

/** M1-D16: the page moved to /members; keep old bookmarks working. */
export const GET: RequestHandler = () => redirect(308, '/members');
