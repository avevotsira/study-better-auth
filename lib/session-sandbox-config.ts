/** Sandbox-only: short TTL + rolling refresh for studying Better Auth session behavior. */
export const SANDBOX_SESSION_EXPIRES_IN_SEC = 180;
export const SANDBOX_SESSION_UPDATE_AGE_SEC = 60;
/** useSession polling interval (seconds); client sees new expiresAt after refetch. */
export const SANDBOX_SESSION_REFETCH_INTERVAL_SEC = 15;
