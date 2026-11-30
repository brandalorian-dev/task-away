import {
	LOGIN_ATTEMPTS_PER_ADDRESS,
	LOGIN_ATTEMPTS_PER_DEVICE,
	LOGIN_ATTEMPTS_PER_USERNAME
} from '$app/env/private';
import { RateLimiter } from './rate-limit';

const FIFTEEN_MINUTES = 15 * 60 * 1000;

/** Per (username, client address), for untrusted browsers. Default 10 per 15 minutes. */
export const loginLimiter = new RateLimiter(LOGIN_ATTEMPTS_PER_ADDRESS, FIFTEEN_MINUTES);

/**
 * Per username from untrusted browsers, regardless of address. Caps brute force even if client
 * addresses are spoofed or every request arrives from the same proxy. Default 50 per 15 minutes.
 */
export const usernameLimiter = new RateLimiter(LOGIN_ATTEMPTS_PER_USERNAME, FIFTEEN_MINUTES);

/**
 * Per trusted device. Trusted devices skip the shared limiters, so someone hammering a username
 * from elsewhere (even the same home network) can't lock its owner out of a browser they already
 * use. Default 10 per 15 minutes.
 */
export const deviceLimiter = new RateLimiter(LOGIN_ATTEMPTS_PER_DEVICE, FIFTEEN_MINUTES);

/** Current-password checks per user on the change-password form: 10 per 15 minutes. */
export const passwordChangeLimiter = new RateLimiter(10, FIFTEEN_MINUTES);
