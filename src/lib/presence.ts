import { PRESENCE_TTL_MS } from "@/lib/constants";
import { redisKey } from "@/lib/namespace";
import type { RedisEvalClient } from "@/lib/redis-types";
import { PRESENCE_SCRIPT } from "@/lib/scripts";

export function presenceMinScore(nowMs = Date.now()): number {
  return nowMs - PRESENCE_TTL_MS;
}

export function shouldTrimPresence(random = Math.random()): boolean {
  return random < 0.08;
}

export async function recordPresence(
  redis: RedisEvalClient,
  sessionId: string,
  options?: { nowMs?: number; trim?: boolean },
): Promise<number> {
  const nowMs = options?.nowMs ?? Date.now();
  const trim = options?.trim ?? shouldTrimPresence();
  const online = await redis.eval<number>(
    PRESENCE_SCRIPT,
    [redisKey("presence")],
    [
      nowMs,
      sessionId,
      trim ? 1 : 0,
      presenceMinScore(nowMs) - 1,
      presenceMinScore(nowMs),
    ],
  );

  return Number(online) || 0;
}

export async function countPresence(
  redis: RedisEvalClient,
  nowMs = Date.now(),
): Promise<number> {
  return redis.zcount(redisKey("presence"), presenceMinScore(nowMs), "+inf");
}
