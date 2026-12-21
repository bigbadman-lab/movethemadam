import {
  PRESENCE_TAB_TTL_SECONDS,
  PRESENCE_TTL_MS,
  RECENT_WINDOW_MS,
} from "@/lib/constants";
import { redisKey } from "@/lib/namespace";
import type { RedisEvalClient } from "@/lib/redis-types";
import {
  PRESENCE_LEAVE_SCRIPT,
  PRESENCE_SCRIPT,
  PRESENCE_SWEEP_SCRIPT,
} from "@/lib/scripts";

export type PresenceCounts = {
  online: number;
  recent: number;
};

export function presenceMinScore(nowMs = Date.now()): number {
  return nowMs - PRESENCE_TTL_MS;
}

export function recentMinScore(nowMs = Date.now()): number {
  return nowMs - RECENT_WINDOW_MS;
}

export function shouldTrimPresence(random = Math.random()): boolean {
  return random < 0.08;
}

function presenceTabsKey(sessionId: string): string {
  return redisKey(`presence:tabs:${sessionId}`);
}

function asCount(value: unknown): number {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : 0;
}

export function parsePresenceCounts(value: unknown): PresenceCounts {
  if (Array.isArray(value) && value.length >= 2) {
    return {
      online: asCount(value[0]),
      recent: asCount(value[1]),
    };
  }

  return {
    online: asCount(value),
    recent: 0,
  };
}

export async function recordPresence(
  redis: RedisEvalClient,
  sessionId: string,
  options?: { nowMs?: number; trim?: boolean; tabId?: string },
): Promise<PresenceCounts> {
  const nowMs = options?.nowMs ?? Date.now();
  const trim = options?.trim ?? shouldTrimPresence();
  const result = await redis.eval<unknown>(
    PRESENCE_SCRIPT,
    [
      redisKey("presence"),
      presenceTabsKey(sessionId),
      redisKey("recent"),
    ],
    [
      nowMs,
      sessionId,
      options?.tabId ?? "",
      trim ? 1 : 0,
      presenceMinScore(nowMs) - 1,
      presenceMinScore(nowMs),
      PRESENCE_TAB_TTL_SECONDS,
      recentMinScore(nowMs) - 1,
      recentMinScore(nowMs),
    ],
  );

  return parsePresenceCounts(result);
}

export async function leavePresence(
  redis: RedisEvalClient,
  sessionId: string,
  tabId: string,
  nowMs = Date.now(),
): Promise<PresenceCounts> {
  const result = await redis.eval<unknown>(
    PRESENCE_LEAVE_SCRIPT,
    [redisKey("presence"), presenceTabsKey(sessionId), redisKey("recent")],
    [
      sessionId,
      tabId,
      presenceMinScore(nowMs) - 1,
      presenceMinScore(nowMs),
      recentMinScore(nowMs),
    ],
  );

  return parsePresenceCounts(result);
}

export async function sweepPresence(
  redis: RedisEvalClient,
  nowMs = Date.now(),
): Promise<PresenceCounts> {
  const result = await redis.eval<unknown>(
    PRESENCE_SWEEP_SCRIPT,
    [redisKey("presence"), redisKey("recent")],
    [
      presenceMinScore(nowMs) - 1,
      presenceMinScore(nowMs),
      recentMinScore(nowMs) - 1,
      recentMinScore(nowMs),
    ],
  );

  return parsePresenceCounts(result);
}

export async function countPresence(
  redis: RedisEvalClient,
  nowMs = Date.now(),
): Promise<number> {
  return redis.zcount(redisKey("presence"), presenceMinScore(nowMs), "+inf");
}

export async function countRecent(
  redis: RedisEvalClient,
  nowMs = Date.now(),
): Promise<number> {
  return redis.zcount(redisKey("recent"), recentMinScore(nowMs), "+inf");
}
