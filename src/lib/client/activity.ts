import {
  ACTIVITY_MAX_ORIGINS,
  HISTORICAL_EVENT_SKEW_MS,
  LOCAL_CLICK_GUARD_MS,
} from "@/lib/constants";
import { isUuid } from "@/lib/uuid";

export type ActivityTickPayload = {
  t: number;
  d: number;
  s: number;
  at: number;
  o: string[];
  oc: number;
  n: number;
  r?: number;
};

export function parseActivityTick(value: unknown): ActivityTickPayload | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }

  const data = value as Record<string, unknown>;
  if (
    typeof data.t !== "number" ||
    !Number.isInteger(data.t) ||
    data.t < 0 ||
    typeof data.d !== "number" ||
    !Number.isInteger(data.d) ||
    data.d < 0 ||
    typeof data.s !== "number" ||
    !Number.isInteger(data.s) ||
    data.s < 0 ||
    typeof data.at !== "number" ||
    !Number.isInteger(data.at) ||
    data.at <= 0 ||
    typeof data.oc !== "number" ||
    !Number.isInteger(data.oc) ||
    data.oc < 0 ||
    typeof data.n !== "number" ||
    !Number.isInteger(data.n) ||
    data.n < 0 ||
    !Array.isArray(data.o)
  ) {
    return null;
  }

  const origins = data.o
    .filter((item): item is string => typeof item === "string" && isUuid(item))
    .slice(0, ACTIVITY_MAX_ORIGINS);

  return {
    t: data.t,
    d: data.d,
    s: data.s,
    at: data.at,
    o: origins,
    oc: data.oc,
    n: data.n,
    ...(typeof data.r === "number" &&
    Number.isInteger(data.r) &&
    data.r >= 0
      ? { r: data.r }
      : {}),
  };
}

export function isHistoricalActivity(
  eventAt: number,
  liveAfter: number,
  now = Date.now(),
): boolean {
  if (eventAt + HISTORICAL_EVENT_SKEW_MS < liveAfter) {
    return true;
  }

  return eventAt + HISTORICAL_EVENT_SKEW_MS < now - 10_000;
}

export function isLocalActivityEcho(input: {
  tabId: string;
  origins: string[];
  originCount: number;
  lastLocalClickAt: number;
  now?: number;
}): boolean {
  if (input.origins.includes(input.tabId)) {
    return true;
  }

  const originsIncomplete = input.originCount > input.origins.length;
  if (!originsIncomplete) {
    return false;
  }

  const now = input.now ?? Date.now();
  return now - input.lastLocalClickAt < LOCAL_CLICK_GUARD_MS;
}

export function remoteBurstCount(delta: number): number {
  if (delta <= 1) {
    return 4;
  }
  if (delta <= 3) {
    return 6;
  }
  if (delta <= 8) {
    return 9;
  }
  if (delta <= 20) {
    return 12;
  }
  return 16;
}
