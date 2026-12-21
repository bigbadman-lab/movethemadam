import {
  PRESENCE_TAB_TTL_SECONDS,
  PRESENCE_TTL_MS,
} from "@/lib/constants";
import { redisKey } from "@/lib/namespace";
import type { RedisEvalClient } from "@/lib/redis-types";
import {
  PRESENCE_LEAVE_SCRIPT,
  PRESENCE_SCRIPT,
  PRESENCE_SWEEP_SCRIPT,
} from "@/lib/scripts";

export function presenceMinScore(nowMs = Date.now()): number {
  return nowMs - PRESENCE_TTL_MS;
}

export function shouldTrimPresence(random = Math.random()): boolean {
  return random < 0.08;
}

function presenceTabsKey(sessionId: string): string {
  return redisKey(`presence:tabs:${sessionId}`);
}

export async function recordPresence(
  redis: RedisEvalClient,
  sessionId: string,
  options?: { nowMs?: number; trim?: boolean; tabId?: string },
): Promise<number> {
  const nowMs = options?.nowMs ?? Date.now();
  const trim = options?.trim ?? shouldTrimPresence();
  const online = await redis.eval<number>(
    PRESENCE_SCRIPT,
    [redisKey("presence"), presenceTabsKey(sessionId)],
    [
      nowMs,
      sessionId,
      options?.tabId ?? "",
      trim ? 1 : 0,
      presenceMinScore(nowMs) - 1,
      presenceMinScore(nowMs),
      PRESENCE_TAB_TTL_SECONDS,
    ],
  );

  return Number(online) || 0;
}

export async function leavePresence(
  redis: RedisEvalClient,
  sessionId: string,
  tabId: string,
  nowMs = Date.now(),
): Promise<number> {
  const online = await redis.eval<number>(
    PRESENCE_LEAVE_SCRIPT,
    [redisKey("presence"), presenceTabsKey(sessionId)],
    [
      sessionId,
      tabId,
      presenceMinScore(nowMs) - 1,
      presenceMinScore(nowMs),
    ],
  );

  return Number(online) || 0;
}

export async function sweepPresence(
  redis: RedisEvalClient,
  nowMs = Date.now(),
): Promise<number> {
  const online = await redis.eval<number>(
    PRESENCE_SWEEP_SCRIPT,
    [redisKey("presence")],
    [presenceMinScore(nowMs) - 1, presenceMinScore(nowMs)],
  );

  return Number(online) || 0;
}

export async function countPresence(
  redis: RedisEvalClient,
  nowMs = Date.now(),
): Promise<number> {
  return redis.zcount(redisKey("presence"), presenceMinScore(nowMs), "+inf");
}
