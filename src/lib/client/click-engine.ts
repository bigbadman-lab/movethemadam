import {
  CLICK_FLUSH_MS,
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
    statsReady: false,
    unsent: 0,
    inflight: null,
    overflowed: 0,
    delayed: false,
  };
}

export function displayedClicks(state: ClickEngineState): number | null {
  const pending = state.unsent + (state.inflight?.clicks ?? 0);

  if (state.serverTotal === null) {
    return pending > 0 ? pending : null;
  }

  return state.serverTotal + pending;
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
): number | null {
  if (state.inflight) {
    if (now - state.inflight.firstAttemptAt >= RETRY_LIFETIME_MS) {
      return 0;
    }
    return retryDelayMs(state.inflight.attempts);
  }

  if (state.unsent > 0) {
    return CLICK_FLUSH_MS;
  }

  return null;
}
