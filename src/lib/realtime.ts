import "server-only";

import { Realtime } from "@upstash/realtime";

import {
  ACTIVITY_HISTORY_EXPIRE_SECS,
  ACTIVITY_HISTORY_MAX,
  REALTIME_MAX_DURATION_SECS,
} from "@/lib/constants";
import { getActivityChannel } from "@/lib/namespace";
import { getRedis } from "@/lib/redis";
import { realtimeSchema } from "@/lib/realtime-schema";

function createRealtime() {
  return new Realtime({
    schema: realtimeSchema,
    redis: getRedis(),
    maxDurationSecs: REALTIME_MAX_DURATION_SECS,
    history: {
      maxLength: ACTIVITY_HISTORY_MAX,
      expireAfterSecs: ACTIVITY_HISTORY_EXPIRE_SECS,
    },
  });
}

let realtime: ReturnType<typeof createRealtime> | null = null;

export function getRealtime() {
  if (!realtime) {
    realtime = createRealtime();
  }

  return realtime;
}

export function activityChannel() {
  return getRealtime().channel(getActivityChannel());
}
