import { db } from '#lib/server/db/index.ts';
import { household, type Household } from '#lib/server/db/schema.ts';

/**
 * Once setup has completed it can never be undone, so a positive result is cached for the life of
 * the process. A negative result is re-checked on every call until setup finishes.
 */
let setupComplete = false;

export async function getHousehold(): Promise<Household | undefined> {
	const [row] = await db.select().from(household).limit(1);
	if (row) setupComplete = true;
	return row;
}

export async function isSetupComplete(): Promise<boolean> {
	if (setupComplete) return true;
	return (await getHousehold()) !== undefined;
}

export function markSetupComplete(): void {
	setupComplete = true;
}
