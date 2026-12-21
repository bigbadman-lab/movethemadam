import { RATE_LIMIT_WINDOW_SECONDS } from "@/lib/constants";
import { redisKey } from "@/lib/namespace";
import type { RedisEvalClient } from "@/lib/redis-types";
import { RATE_LIMIT_SCRIPT } from "@/lib/scripts";

export async function consumeRateLimit(
  redis: RedisEvalClient,
  kind: "clicks" | "presence" | "realtime",
  ipHash: string,
  limit: number,
): Promise<{ allowed: boolean; remaining: number }> {
  const key = redisKey(`rl:${kind}:${ipHash}`);
  const count = await redis.eval<number>(RATE_LIMIT_SCRIPT, [key], [
    RATE_LIMIT_WINDOW_SECONDS,
  ]);

  return {
    allowed: count <= limit,
    remaining: Math.max(0, limit - count),
  };
}
