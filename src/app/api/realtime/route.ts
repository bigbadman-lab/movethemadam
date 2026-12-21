import { handle } from "@upstash/realtime";
import { connection } from "next/server";

import { REALTIME_RATE_LIMIT } from "@/lib/constants";
import { getClientIp, hashIdentifier } from "@/lib/http";
import { getActivityChannel } from "@/lib/namespace";
import { consumeRateLimit } from "@/lib/rate-limit";
import { getRealtime } from "@/lib/realtime";
import { getRedis } from "@/lib/redis";
import type { RedisEvalClient } from "@/lib/redis-types";

export const maxDuration = 300;

export async function GET(request: Request): Promise<Response> {
  await connection();

  const realtimeHandle = handle({
    realtime: getRealtime(),
    middleware: async ({ request: incoming, channels }) => {
      const allowed = getActivityChannel();
      if (channels.length !== 1 || channels[0] !== allowed) {
        return new Response("Forbidden", { status: 403 });
      }

      try {
        const ipHash = await hashIdentifier(getClientIp(incoming));
        const limit = await consumeRateLimit(
          getRedis() as unknown as RedisEvalClient,
          "realtime",
          ipHash,
          REALTIME_RATE_LIMIT,
        );

        if (!limit.allowed) {
          return new Response("Too Many Requests", {
            status: 429,
            headers: { "Retry-After": "30" },
          });
        }
      } catch {
        return new Response("Unavailable", { status: 503 });
      }
    },
  });

  const response = await realtimeHandle(request);
  return response ?? new Response("Unavailable", { status: 503 });
}
