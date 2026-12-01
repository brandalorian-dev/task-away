import { can, type Actor } from '#lib/server/policy/index.ts';

export type NavIcon = 'tasks' | 'members' | 'categories' | 'settings';
export type NavItem = { href: string; label: string; icon: NavIcon };

/**
 * Main navigation for the signed-in shell, filtered by the policy module.
 */
export function navItems(actor: Actor): NavItem[] {
	const items: NavItem[] = [{ href: '/', label: 'Tasks', icon: 'tasks' }];
	if (can(actor, { action: 'user:manage' })) {
		items.push({ href: '/members', label: 'Members', icon: 'members' });
	}
	if (can(actor, { action: 'category:manage' })) {
		items.push({ href: '/categories', label: 'Categories', icon: 'categories' });
	}
	if (can(actor, { action: 'household:manage' })) {
		items.push({ href: '/settings', label: 'Settings', icon: 'settings' });
	}
	return items;
}
