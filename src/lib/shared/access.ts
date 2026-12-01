/** Access levels (M1-D14) as people see them. Shared by the server and the pages. */
export const ACCESS_LEVELS = ['admin', 'member', 'supervised'] as const;
export type AccessLevelName = (typeof ACCESS_LEVELS)[number];

export const ACCESS_LEVEL_LABELS: Record<AccessLevelName, string> = {
	admin: 'Admin',
	member: 'Member',
	supervised: 'Supervised'
};

export const ACCESS_LEVEL_DESCRIPTIONS: Record<AccessLevelName, string> = {
	admin: 'Runs the household: sees and manages every task, member, and setting.',
	member: 'Manages their own tasks, plus the tasks of anyone they oversee.',
	supervised: 'Sees only their own tasks; can create tasks for themselves.'
};

/** A submitted or stored value as an access level, if it is one. */
export function asAccessLevel(value: unknown): AccessLevelName | undefined {
	return ACCESS_LEVELS.find((level) => level === value);
}
