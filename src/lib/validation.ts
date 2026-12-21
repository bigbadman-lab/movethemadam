import { MAX_BATCH_CLICKS } from "@/lib/constants";
import { isUuid } from "@/lib/uuid";

export type ClickPayload = {
  batchId: string;
  sessionId: string;
  clicks: number;
  heartbeat?: boolean;
};

export type PresencePayload = {
  sessionId: string;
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

  if (!hasOnlyKeys(value, ["batchId", "sessionId", "clicks", "heartbeat"])) {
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

  return {
    batchId: value.batchId,
    sessionId: value.sessionId,
    clicks: value.clicks,
    heartbeat: value.heartbeat === true,
  };
}

export function parsePresencePayload(value: unknown): PresencePayload | null {
  if (!isPlainObject(value) || !hasOnlyKeys(value, ["sessionId"])) {
    return null;
  }

  if (!isUuid(value.sessionId)) {
    return null;
  }

  return { sessionId: value.sessionId };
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
