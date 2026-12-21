export const MAX_BATCH_CLICKS = 100;
export const MAX_PENDING_CLICKS = 1000;
export const CLICK_FLUSH_MS = 5000;
export const STATS_POLL_MS = 5_000;
export const STATS_POLL_IDLE_MS = 15_000;
export const STATS_POLL_QUIET_MS = 30_000;
export const STATS_CDN_CACHE_SECONDS = 3;
export const STATS_CDN_STALE_SECONDS = 6;
export const PRESENCE_HEARTBEAT_MS = 30_000;
export const PRESENCE_TTL_MS = 60_000;
export const PRESENCE_STATS_TRIM_PROBABILITY = 0.08;
export const BATCH_IDEMPOTENCY_TTL_SECONDS = 600;
export const RETRY_LIFETIME_MS = 5 * 60 * 1000;
export const REQUEST_TIMEOUT_MS = 8000;
export const MAX_REQUEST_BODY_BYTES = 1024;
export const PERSONAL_PERSIST_MS = 800;

export const CLICK_RATE_LIMIT = 600;
export const PRESENCE_RATE_LIMIT = 180;
export const RATE_LIMIT_WINDOW_SECONDS = 60;

export const SESSION_STORAGE_KEY = "mta:session-id";
export const PERSONAL_STORAGE_KEY = "mta:personal-clicks";
export const HEARTBEAT_STORAGE_KEY = "mta:last-heartbeat";
