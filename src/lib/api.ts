import { after } from "next/server";

import {
  CLICK_RATE_LIMIT,
  PRESENCE_RATE_LIMIT,
  STATS_CDN_CACHE_SECONDS,
  STATS_CDN_STALE_SECONDS,
} from "@/lib/constants";
import {
  publishAcceptedActivity,
  publishPresenceActivity,
} from "@/lib/activity";
import { applyClickBatch } from "@/lib/clicks";
import {
  getClientIp,
  hashIdentifier,
  isSameOriginRequest,
  jsonResponse,
  readBoundedJson,
} from "@/lib/http";
import { leavePresence, recordPresence } from "@/lib/presence";
import { consumeRateLimit } from "@/lib/rate-limit";
import { getRedis } from "@/lib/redis";
import type { RedisEvalClient } from "@/lib/redis-types";
import { readPublicStats } from "@/lib/stats";
import { parseClickPayload, parsePresencePayload } from "@/lib/validation";

function redisFailure(): Response {
  return jsonResponse({ error: "unavailable" }, 503);
}

async function withRedis<T>(
  work: (redis: RedisEvalClient) => Promise<T>,
): Promise<T | Response> {
  try {
    return await work(getRedis() as unknown as RedisEvalClient);
  } catch {
    return redisFailure();
  }
}

export async function handleStatsGet(): Promise<Response> {
  const result = await withRedis((redis) => readPublicStats(redis));
  if (result instanceof Response) {
    return result;
  }

  const cacheControl = `public, max-age=0, s-maxage=${STATS_CDN_CACHE_SECONDS}, stale-while-revalidate=${STATS_CDN_STALE_SECONDS}`;

  return Response.json(result, {
    status: 200,
    headers: {
      "Cache-Control": cacheControl,
      "CDN-Cache-Control": `public, s-maxage=${STATS_CDN_CACHE_SECONDS}, stale-while-revalidate=${STATS_CDN_STALE_SECONDS}`,
      "Vercel-CDN-Cache-Control": `public, s-maxage=${STATS_CDN_CACHE_SECONDS}, stale-while-revalidate=${STATS_CDN_STALE_SECONDS}`,
    },
  });
}

async function enforceWriteGuards(
  request: Request,
  kind: "clicks" | "presence",
): Promise<Response | null> {
  if (!isSameOriginRequest(request)) {
    return jsonResponse({ error: "forbidden" }, 403);
  }

  const ipHash = await hashIdentifier(getClientIp(request));
  const limit = kind === "clicks" ? CLICK_RATE_LIMIT : PRESENCE_RATE_LIMIT;
  const redisResult = await withRedis((redis) =>
    consumeRateLimit(redis, kind, ipHash, limit),
  );

  if (redisResult instanceof Response) {
    return redisResult;
  }

  if (!redisResult.allowed) {
    return jsonResponse({ error: "rate_limited" }, 429, {
      "Retry-After": "30",
    });
  }

  return null;
}

export async function handleClicksPost(request: Request): Promise<Response> {
  if (!isSameOriginRequest(request)) {
    return jsonResponse({ error: "forbidden" }, 403);
  }

  const body = await readBoundedJson(request);
  if (!body.ok) {
    return jsonResponse({ error: "invalid_request" }, body.status);
  }

  const payload = parseClickPayload(body.value);
  if (!payload) {
    return jsonResponse({ error: "invalid_request" }, 400);
  }

  const guard = await enforceWriteGuards(request, "clicks");
  if (guard) {
    return guard;
  }

  const result = await withRedis((redis) =>
    applyClickBatch(redis, {
      batchId: payload.batchId,
      sessionId: payload.sessionId,
      clicks: payload.clicks,
      heartbeat: payload.heartbeat === true,
      tabId: payload.tabId,
    }),
  );

  if (result instanceof Response) {
    return result;
  }

  if (result.accepted) {
    after(() =>
      publishAcceptedActivity({
        clicks: payload.clicks,
        tabId: payload.tabId,
      }),
    );
  }

  return jsonResponse(
    {
      batchId: payload.batchId,
      clicks: result.clicks,
      accepted: result.accepted,
      ...(result.online === null ? {} : { online: result.online }),
      ...(result.recent === null ? {} : { recent: result.recent }),
    },
    200,
  );
}

export async function handlePresencePost(request: Request): Promise<Response> {
  if (!isSameOriginRequest(request)) {
    return jsonResponse({ error: "forbidden" }, 403);
  }

  const body = await readBoundedJson(request);
  if (!body.ok) {
    return jsonResponse({ error: "invalid_request" }, body.status);
  }

  const payload = parsePresencePayload(body.value);
  if (!payload) {
    return jsonResponse({ error: "invalid_request" }, 400);
  }

  const guard = await enforceWriteGuards(request, "presence");
  if (guard) {
    return guard;
  }

  const result = await withRedis(async (redis) => {
    if (payload.leave && payload.tabId) {
      return leavePresence(redis, payload.sessionId, payload.tabId);
    }

    return recordPresence(redis, payload.sessionId, {
      tabId: payload.tabId,
      trim: true,
    });
  });

  if (result instanceof Response) {
    return result;
  }

  after(() => publishPresenceActivity());

  return jsonResponse({ online: result.online, recent: result.recent }, 200);
}
