import "server-only";

import { Redis } from "@upstash/redis";

import { getRedisEnv } from "@/lib/env";

let redis: Redis | undefined;

export function getRedis(): Redis {
  if (!redis) {
    const { redisUrl, redisToken } = getRedisEnv();
    redis = new Redis({
      url: redisUrl,
      token: redisToken,
    });
  }

  return redis;
}
