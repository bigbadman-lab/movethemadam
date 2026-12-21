import "server-only";

import {
  ACTIVITY_COALESCE_MS,
  ACTIVITY_FLUSH_ATTEMPTS,
  ACTIVITY_LOCK_MS,
  ACTIVITY_MAX_ORIGINS,
  ACTIVITY_PENDING_TTL_SECONDS,
} from "@/lib/constants";
import { redisKey } from "@/lib/namespace";
import { presenceMinScore, recentMinScore } from "@/lib/presence";
import { activityChannel } from "@/lib/realtime";
import { getRedis } from "@/lib/redis";
import {
  ACTIVITY_CLAIM_SCRIPT,
  ACTIVITY_RECORD_SCRIPT,
  ACTIVITY_RELEASE_SCRIPT,
  ACTIVITY_TAKE_SCRIPT,
} from "@/lib/scripts";
import { isUuid } from "@/lib/uuid";

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function asNumber(value: unknown): number {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

export async function recordAcceptedActivity(input: {
  clicks: number;
  tabId?: string;
}): Promise<void> {
  const redis = getRedis();
  const tabId = input.tabId && isUuid(input.tabId) ? input.tabId : "";

  await redis.eval(
    ACTIVITY_RECORD_SCRIPT,
    [
      redisKey("activity:pending"),
      redisKey("activity:origins"),
      redisKey("activity:dirty"),
    ],
    [input.clicks, tabId, ACTIVITY_PENDING_TTL_SECONDS],
  );
}

export async function markPresenceDirty(): Promise<void> {
  const redis = getRedis();
  await redis.set(redisKey("activity:dirty"), "1", {
    ex: ACTIVITY_PENDING_TTL_SECONDS,
  });
}

async function claimFlushLock(): Promise<boolean> {
  const redis = getRedis();
  const result = await redis.eval<[number] | number[]>(
    ACTIVITY_CLAIM_SCRIPT,
    [redisKey("activity:lock")],
    [ACTIVITY_LOCK_MS],
  );

  return Array.isArray(result) && Number(result[0]) === 1;
}

async function takePendingActivity(): Promise<{
  pending: number;
  total: number;
  seq: number;
  originCount: number;
  origins: string[];
  online: number;
  recent: number;
  shouldEmit: boolean;
}> {
  const redis = getRedis();
  const nowMs = Date.now();
  const result = await redis.eval<unknown[]>(
    ACTIVITY_TAKE_SCRIPT,
    [
      redisKey("activity:pending"),
      redisKey("activity:origins"),
      redisKey("activity:dirty"),
      redisKey("clicks"),
      redisKey("activity:seq"),
      redisKey("presence"),
      redisKey("activity:online"),
      redisKey("recent"),
      redisKey("activity:recent"),
    ],
    [
      ACTIVITY_MAX_ORIGINS,
      presenceMinScore(nowMs) - 1,
      presenceMinScore(nowMs),
      recentMinScore(nowMs) - 1,
      recentMinScore(nowMs),
    ],
  );
  const rows = Array.isArray(result) ? result : [];

  const pending = asNumber(rows[0]);
  const total = asNumber(rows[1]);
  const seq = asNumber(rows[2]);
  const originCount = asNumber(rows[3]);
  const rawOrigins = Array.isArray(rows[4]) ? rows[4] : [];
  const origins = rawOrigins
    .filter((value): value is string => typeof value === "string" && isUuid(value))
    .slice(0, ACTIVITY_MAX_ORIGINS);

  return {
    pending,
    total,
    seq,
    originCount,
    origins,
    online: asNumber(rows[5]),
    recent: asNumber(rows[7]),
    shouldEmit: asNumber(rows[6]) === 1,
  };
}

async function releaseFlushLock(): Promise<boolean> {
  const redis = getRedis();
  const dirty = await redis.eval<unknown[]>(
    ACTIVITY_RELEASE_SCRIPT,
    [
      redisKey("activity:lock"),
      redisKey("activity:dirty"),
      redisKey("activity:pending"),
    ],
    [],
  );

  if (Array.isArray(dirty)) {
    return Number(dirty[0]) === 1;
  }

  return Number(dirty) === 1;
}

async function emitActivityTick(): Promise<boolean> {
  const snapshot = await takePendingActivity();
  if (!snapshot.shouldEmit) {
    return false;
  }

  await activityChannel().emit("activity.tick", {
    t: snapshot.total,
    d: snapshot.pending,
    s: snapshot.seq,
    at: Date.now(),
    o: snapshot.origins,
    oc: snapshot.originCount,
    n: snapshot.online,
    r: snapshot.recent,
  });

  return true;
}

export async function flushActivityBroadcast(): Promise<void> {
  for (let attempt = 0; attempt < ACTIVITY_FLUSH_ATTEMPTS; attempt += 1) {
    const claimed = await claimFlushLock();
    if (!claimed) {
      await sleep(60 + Math.round(Math.random() * 40));
      continue;
    }

    try {
      await sleep(ACTIVITY_COALESCE_MS);
      await emitActivityTick();
    } finally {
      const dirty = await releaseFlushLock();
      if (!dirty) {
        return;
      }
    }
  }
}

export async function publishAcceptedActivity(input: {
  clicks: number;
  tabId?: string;
}): Promise<void> {
  try {
    await recordAcceptedActivity(input);
    await flushActivityBroadcast();
  } catch {
    // Accepted clicks stay authoritative even if the live broadcast fails.
  }
}

export async function publishPresenceActivity(): Promise<void> {
  try {
    await markPresenceDirty();
    await flushActivityBroadcast();
  } catch {
    // Presence remains authoritative in Redis even if the broadcast fails.
  }
}
