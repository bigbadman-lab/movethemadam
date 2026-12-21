import { MAX_BATCH_CLICKS } from "@/lib/constants";
import { isUuid } from "@/lib/uuid";

export type ClickPayload = {
  batchId: string;
  sessionId: string;
  clicks: number;
  heartbeat?: boolean;
  tabId?: string;
};

export type PresencePayload = {
  sessionId: string;
  tabId?: string;
  leave?: boolean;
};

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasOnlyKeys(
  value: Record<string, unknown>,
  allowed: readonly string[],
): boolean {
  return Object.keys(value).every((key) => allowed.includes(key));
}

export function parseClickPayload(value: unknown): ClickPayload | null {
  if (!isPlainObject(value)) {
    return null;
  }

  if (
    !hasOnlyKeys(value, ["batchId", "sessionId", "clicks", "heartbeat", "tabId"])
  ) {
    return null;
  }

  if (!isUuid(value.batchId) || !isUuid(value.sessionId)) {
    return null;
  }

  if (
    typeof value.clicks !== "number" ||
    !Number.isInteger(value.clicks) ||
    value.clicks < 1 ||
    value.clicks > MAX_BATCH_CLICKS
  ) {
    return null;
  }

  if (
    value.heartbeat !== undefined &&
    typeof value.heartbeat !== "boolean"
  ) {
    return null;
  }

  if (value.tabId !== undefined && !isUuid(value.tabId)) {
    return null;
  }

  return {
    batchId: value.batchId,
    sessionId: value.sessionId,
    clicks: value.clicks,
    heartbeat: value.heartbeat === true,
    tabId: typeof value.tabId === "string" ? value.tabId : undefined,
  };
}

export function parsePresencePayload(value: unknown): PresencePayload | null {
  if (
    !isPlainObject(value) ||
    !hasOnlyKeys(value, ["sessionId", "tabId", "leave"])
  ) {
    return null;
  }

  if (!isUuid(value.sessionId)) {
    return null;
  }

  if (value.tabId !== undefined && !isUuid(value.tabId)) {
    return null;
  }

  if (value.leave !== undefined && typeof value.leave !== "boolean") {
    return null;
  }

  if (value.leave === true && typeof value.tabId !== "string") {
    return null;
  }

  return {
    sessionId: value.sessionId,
    tabId: typeof value.tabId === "string" ? value.tabId : undefined,
    leave: value.leave === true,
  };
}

export function parseNonNegativeInteger(value: unknown): number | null {
  if (typeof value === "number" && Number.isInteger(value) && value >= 0) {
    return value;
  }

  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    if (Number.isInteger(parsed) && parsed >= 0) {
      return parsed;
    }
  }

  return null;
}
