import {
  LIVE_PRESENCE_THRESHOLD,
  PRESENCE_HEARTBEAT_MS,
  STATS_CDN_CACHE_SECONDS,
  STATS_POLL_IDLE_MS,
  STATS_POLL_MS,
  STATS_POLL_QUIET_MS,
  STATS_POLL_REALTIME_MS,
} from "@/lib/constants";

export function formatCount(value: number): string {
  return value.toLocaleString("en-US");
}

export function formatOnlinePresence(online: number | null): string {
  if (online === null) {
    return "— people waiting for Adam";
  }

  const noun = online === 1 ? "person" : "people";
  return `${formatCount(online)} ${noun} waiting for Adam`;
}

export function formatRecentPresence(recent: number | null): string {
  if (recent === null) {
    return "— recently active";
  }

  return `${formatCount(recent)} recently active`;
}

export function formatPresenceLabel(
  online: number | null,
  recent: number | null,
): string {
  if (online === null) {
    return formatOnlinePresence(null);
  }

  if (online >= LIVE_PRESENCE_THRESHOLD) {
    return formatOnlinePresence(online);
  }

  return formatRecentPresence(recent);
}

export function pollDelayMs(
  idleForMs: number,
  random = Math.random(),
  realtimeHealthy = false,
): number {
  if (realtimeHealthy) {
    return Math.round(STATS_POLL_REALTIME_MS * (0.85 + random * 0.3));
  }

  const base =
    idleForMs > 180_000
      ? STATS_POLL_QUIET_MS
      : idleForMs > 60_000
        ? STATS_POLL_IDLE_MS
        : STATS_POLL_MS;
  return Math.round(base * (0.85 + random * 0.3));
}

export function shouldRunVisibleSync(visible: boolean): boolean {
  return visible;
}

export function isFreshTimestamp(
  timestamp: number,
  now: number,
  maxAgeMs: number,
): boolean {
  return timestamp > 0 && now - timestamp < maxAgeMs;
}

export function shouldFetchStats(input: {
  visible: boolean;
  inFlight: boolean;
  now: number;
  lastOnlineAt: number;
  lastClicksAt: number;
  realtimeHealthy?: boolean;
}): boolean {
  if (!input.visible || input.inFlight) {
    return false;
  }

  const onlineFresh = isFreshTimestamp(
    input.lastOnlineAt,
    input.now,
    STATS_CDN_CACHE_SECONDS * 1000,
  );
  const clicksFresh = isFreshTimestamp(
    input.lastClicksAt,
    input.now,
    input.realtimeHealthy ? STATS_POLL_REALTIME_MS : STATS_POLL_MS,
  );

  return !(onlineFresh && clicksFresh);
}

export function shouldSendStandaloneHeartbeat(input: {
  visible: boolean;
  inFlight: boolean;
  now: number;
  lastHeartbeatAt: number;
  force?: boolean;
}): boolean {
  if (!input.visible || input.inFlight) {
    return false;
  }

  if (input.force) {
    return true;
  }

  return input.now - input.lastHeartbeatAt >= PRESENCE_HEARTBEAT_MS;
}

export function shouldPiggybackHeartbeat(
  now: number,
  lastHeartbeatAt: number,
): boolean {
  return now - lastHeartbeatAt >= PRESENCE_HEARTBEAT_MS;
}

export function applyOnlineCount(
  current: number | null,
  next: unknown,
): number | null {
  if (typeof next !== "number" || !Number.isInteger(next) || next < 0) {
    return current;
  }

  return next;
}
