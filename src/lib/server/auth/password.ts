import { hash, verify } from '@node-rs/argon2';

/** OWASP-recommended argon2id baseline (19 MiB, t=2, p=1): safe and still quick on a Raspberry Pi. */
const options = {
	memoryCost: 19_456,
	timeCost: 2,
	parallelism: 1,
	outputLen: 32
} as const;

export function hashPassword(password: string): Promise<string> {
	return hash(password, options);
}

export async function verifyPassword(passwordHash: string, password: string): Promise<boolean> {
	try {
		return await verify(passwordHash, password);
	} catch {
		return false;
	}
}

/**
 * A precomputed hash used to spend the same time verifying when a username does not exist,
 * so response timing does not reveal which usernames are valid.
 */
let dummyHash: Promise<string> | undefined;

/** Called from the server `init` hook so the first unknown-username login costs one verify, not two. */
export function warmUpDummyHash(): Promise<string> {
	return (dummyHash ??= hashPassword('task-away-dummy-password'));
}

export async function burnVerifyTime(password: string): Promise<void> {
	await verifyPassword(await warmUpDummyHash(), password);
}
