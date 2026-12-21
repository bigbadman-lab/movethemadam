import { PRESENCE_STATS_TRIM_PROBABILITY } from "@/lib/constants";
import { redisKey } from "@/lib/namespace";
import { countPresence, countRecent, sweepPresence } from "@/lib/presence";
import type { RedisEvalClient } from "@/lib/redis-types";
import { parseNonNegativeInteger } from "@/lib/validation";

export function shouldTrimPresenceOnStats(
  random = Math.random(),
): boolean {
  return random < PRESENCE_STATS_TRIM_PROBABILITY;
}

export type PublicStats = {
  clicks: number;
  online: number;
  recent: number;
};

export async function readPublicStats(
  redis: RedisEvalClient,
  nowMs = Date.now(),
): Promise<PublicStats> {
  if (shouldTrimPresenceOnStats()) {
    const swept = await sweepPresence(redis, nowMs);
    const rawClicks = await redis.get(redisKey("clicks"));
    return {
      clicks: parseNonNegativeInteger(rawClicks) ?? 0,
      online: swept.online,
      recent: swept.recent,
    };
  }

  const [rawClicks, online, recent] = await Promise.all([
    redis.get(redisKey("clicks")),
    countPresence(redis, nowMs),
    countRecent(redis, nowMs),
  ]);

  return {
    clicks: parseNonNegativeInteger(rawClicks) ?? 0,
    online: Number(online) || 0,
    recent: Number(recent) || 0,
  };
}
