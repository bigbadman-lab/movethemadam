import {
  CLICK_FLUSH_MAX_MS,
  CLICK_FLUSH_MIN_MS,
  CLICK_FLUSH_MS,
  CLICK_FLUSH_SUSTAINED_AFTER,
  CLICK_FLUSH_SUSTAINED_MS,
  MAX_BATCH_CLICKS,
  MAX_PENDING_CLICKS,
  RETRY_LIFETIME_MS,
} from "@/lib/constants";
import { createUuid } from "@/lib/uuid";

export type InflightBatch = {
  batchId: string;
  clicks: number;
  firstAttemptAt: number;
  attempts: number;
};

export type ClickEngineState = {
  serverTotal: number | null;
  liveTotal: number | null;
  statsReady: boolean;
  unsent: number;
  inflight: InflightBatch | null;
  overflowed: number;
  delayed: boolean;
};

export type ClickAck = {
  batchId: string;
  clicks: number;
};

export function createClickEngineState(): ClickEngineState {
  return {
    serverTotal: null,
    liveTotal: null,
    statsReady: false,
    unsent: 0,
    inflight: null,
    overflowed: 0,
    delayed: false,
  };
}

export function displayedClicks(state: ClickEngineState): number | null {
  const pending = state.unsent + (state.inflight?.clicks ?? 0);
  const optimistic =
    state.serverTotal === null
      ? pending > 0
        ? pending
        : null
      : state.serverTotal + pending;

  if (optimistic === null) {
    return state.liveTotal;
  }

  if (state.liveTotal === null) {
    return optimistic;
  }

  return Math.max(optimistic, state.liveTotal);
}

export function recordLocalClick(state: ClickEngineState): ClickEngineState {
  const pending = state.unsent + (state.inflight?.clicks ?? 0);
  if (pending >= MAX_PENDING_CLICKS) {
    return { ...state, overflowed: state.overflowed + 1 };
  }

  return { ...state, unsent: state.unsent + 1 };
}

export function applyStatsSnapshot(
  state: ClickEngineState,
  clicks: number,
): ClickEngineState {
  if (!Number.isInteger(clicks) || clicks < 0) {
    return state;
  }

  if (state.inflight) {
    return {
      ...state,
      statsReady: true,
    };
  }

  if (state.serverTotal !== null && clicks < state.serverTotal) {
    return { ...state, statsReady: true };
  }

  return {
    ...state,
    serverTotal: clicks,
    liveTotal:
      state.liveTotal === null ? clicks : Math.max(state.liveTotal, clicks),
    statsReady: true,
    delayed: false,
  };
}

export function applyRealtimeTotal(
  state: ClickEngineState,
  clicks: number,
): ClickEngineState {
  if (!Number.isInteger(clicks) || clicks < 0) {
    return state;
  }

  if (state.liveTotal !== null && clicks < state.liveTotal) {
    return { ...state, statsReady: true };
  }

  const nextLive = state.liveTotal === null ? clicks : Math.max(state.liveTotal, clicks);

  if (state.inflight) {
    return {
      ...state,
      liveTotal: nextLive,
      statsReady: true,
    };
  }

  if (state.serverTotal !== null && clicks < state.serverTotal) {
    return {
      ...state,
      liveTotal: nextLive,
      statsReady: true,
    };
  }

  return {
    ...state,
    serverTotal: clicks,
    liveTotal: nextLive,
    statsReady: true,
    delayed: false,
  };
}

export function markStatsUnavailable(state: ClickEngineState): ClickEngineState {
  return {
    ...state,
    statsReady: true,
    delayed: state.serverTotal === null ? true : state.delayed,
  };
}

export function takeBatch(
  state: ClickEngineState,
  now: number,
  batchId = createUuid(),
): { state: ClickEngineState; batch: InflightBatch | null } {
  if (state.inflight || state.unsent <= 0) {
    return { state, batch: null };
  }

  const clicks = Math.min(MAX_BATCH_CLICKS, state.unsent);
  const batch: InflightBatch = {
    batchId,
    clicks,
    firstAttemptAt: now,
    attempts: 1,
  };

  return {
    state: {
      ...state,
      unsent: state.unsent - clicks,
      inflight: batch,
    },
    batch,
  };
}

export function markRetry(
  state: ClickEngineState,
  now: number,
): ClickEngineState {
  if (!state.inflight) {
    return state;
  }

  if (now - state.inflight.firstAttemptAt >= RETRY_LIFETIME_MS) {
    return expireInflight(state);
  }

  return {
    ...state,
    delayed: true,
    inflight: {
      ...state.inflight,
      attempts: state.inflight.attempts + 1,
    },
  };
}

export function applyClickAck(
  state: ClickEngineState,
  ack: ClickAck,
): ClickEngineState {
  if (!state.inflight || state.inflight.batchId !== ack.batchId) {
    return state;
  }

  if (!Number.isInteger(ack.clicks) || ack.clicks < 0) {
    return state;
  }

  const nextTotal =
    state.serverTotal === null
      ? ack.clicks
      : Math.max(state.serverTotal, ack.clicks);

  return {
    ...state,
    serverTotal: nextTotal,
    liveTotal:
      state.liveTotal === null ? nextTotal : Math.max(state.liveTotal, nextTotal),
    statsReady: true,
    inflight: null,
    delayed: false,
  };
}

export function expireInflight(state: ClickEngineState): ClickEngineState {
  if (!state.inflight) {
    return state;
  }

  return {
    ...state,
    inflight: null,
    delayed: true,
  };
}

export function retryDelayMs(attempts: number, random = Math.random()): number {
  const base = Math.min(30_000, 1000 * 2 ** Math.max(0, attempts - 1));
  return Math.round(base * (0.7 + random * 0.6));
}

export function nextFlushDelayMs(
  state: ClickEngineState,
  now: number,
  recentFlushes = 0,
  random = Math.random(),
): number | null {
  if (state.inflight) {
    if (now - state.inflight.firstAttemptAt >= RETRY_LIFETIME_MS) {
      return 0;
    }
    return retryDelayMs(state.inflight.attempts);
  }

  if (state.unsent > 0) {
    if (recentFlushes >= CLICK_FLUSH_SUSTAINED_AFTER) {
      return CLICK_FLUSH_SUSTAINED_MS;
    }

    const span = CLICK_FLUSH_MAX_MS - CLICK_FLUSH_MIN_MS;
    return Math.round(CLICK_FLUSH_MIN_MS + span * random) || CLICK_FLUSH_MS;
  }

  return null;
}
