import { can, type Actor } from '#lib/server/policy/index.ts';

export type NavIcon = 'tasks' | 'members' | 'categories' | 'settings';
export type NavItem = { href: string; label: string; icon: NavIcon };

/**
 * Main navigation for the signed-in shell, filtered by the policy module. Categories and Settings
 * (M1.9) are added here as their pages land.
 */
export function navItems(actor: Actor): NavItem[] {
	const items: NavItem[] = [{ href: '/', label: 'Tasks', icon: 'tasks' }];
	if (can(actor, { action: 'user:manage' })) {
		items.push({ href: '/members', label: 'Members', icon: 'members' });
	}
	return items;
}
