/**
 * The per-username sign-in cap the e2e server runs with (LOGIN_ATTEMPTS_PER_USERNAME). Every
 * signIn() from a fresh browser counts toward it and success doesn't reset it, so the suite needs
 * headroom; 99-lockout sends this many guesses to prove the cap still locks the username.
 */
export const USERNAME_LIMIT = 150;
