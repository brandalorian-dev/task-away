export type NavIcon = 'tasks' | 'family' | 'categories' | 'settings';
export type NavItem = { href: string; label: string; icon: NavIcon };

/**
 * Main navigation for the signed-in shell. Parent-only pages (Family in M1.3, Categories and
 * Settings in M1.9) are added here as they land, each gated with `can()` from the policy module.
 */
export function navItems(): NavItem[] {
	return [{ href: '/', label: 'Tasks', icon: 'tasks' }];
}
