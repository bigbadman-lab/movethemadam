import {
  BATCH_IDEMPOTENCY_TTL_SECONDS,
  PRESENCE_TAB_TTL_SECONDS,
} from "@/lib/constants";
import { redisKey } from "@/lib/namespace";
import { presenceMinScore, recentMinScore } from "@/lib/presence";
import type { RedisEvalClient } from "@/lib/redis-types";
import { CLICK_BATCH_SCRIPT } from "@/lib/scripts";
import { parseNonNegativeInteger } from "@/lib/validation";

export type ClickBatchResult = {
  clicks: number;
  accepted: boolean;
  online: number | null;
  recent: number | null;
};

export async function applyClickBatch(
  redis: RedisEvalClient,
  input: {
    batchId: string;
    sessionId: string;
    clicks: number;
    heartbeat: boolean;
    tabId?: string;
    nowMs?: number;
  },
): Promise<ClickBatchResult> {
  const nowMs = input.nowMs ?? Date.now();
  const tabId = input.tabId ?? "";
  const result = await redis.eval<unknown[]>(
    CLICK_BATCH_SCRIPT,
    [
      redisKey("clicks"),
      redisKey(`batch:${input.batchId}`),
      redisKey("presence"),
      redisKey(`presence:tabs:${input.sessionId}`),
      redisKey("recent"),
    ],
    [
      input.clicks,
      BATCH_IDEMPOTENCY_TTL_SECONDS,
      input.sessionId,
      nowMs,
      input.heartbeat ? 1 : 0,
      presenceMinScore(nowMs),
      tabId,
      PRESENCE_TAB_TTL_SECONDS,
      recentMinScore(nowMs),
    ],
  );

  if (!Array.isArray(result) || result.length < 2) {
    throw new Error("CLICK_SCRIPT_INVALID_RESULT");
  }

  const total = parseNonNegativeInteger(result[0]);
  const acceptedFlag = Number(result[1]);
  const onlineRaw = result.length > 2 ? Number(result[2]) : -1;
  const recentRaw = result.length > 3 ? Number(result[3]) : -1;

  if (total === null || (acceptedFlag !== 0 && acceptedFlag !== 1)) {
    throw new Error("CLICK_SCRIPT_INVALID_RESULT");
  }

  return {
    clicks: total,
    accepted: acceptedFlag === 1,
    online:
      Number.isInteger(onlineRaw) && onlineRaw >= 0 ? onlineRaw : null,
    recent:
      Number.isInteger(recentRaw) && recentRaw >= 0 ? recentRaw : null,
  };
}
