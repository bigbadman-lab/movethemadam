import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  applyClickAck,
  applyStatsSnapshot,
  createClickEngineState,
  displayedClicks,
  recordLocalClick,
  takeBatch,
} from "../src/lib/client/click-engine";
import {
  applyOnlineCount,
  formatOnlinePresence,
  pollDelayMs,
  shouldFetchStats,
  shouldPiggybackHeartbeat,
  shouldRunVisibleSync,
  shouldSendStandaloneHeartbeat,
} from "../src/lib/client/live-sync";
import {
  PRESENCE_HEARTBEAT_MS,
  STATS_POLL_MS,
} from "../src/lib/constants";

describe("live visitor sync", () => {
  it("keeps refreshing stats during continuous clicking", () => {
    const now = 50_000;
    assert.equal(
      shouldFetchStats({
        visible: true,
        inFlight: false,
        now,
        lastOnlineAt: now - STATS_POLL_MS,
        lastClicksAt: now - 1_000,
      }),
      true,
    );
  });

  it("does not let a click-only acknowledgement suppress online refresh", () => {
    const now = 80_000;
    assert.equal(
      shouldFetchStats({
        visible: true,
        inFlight: false,
        now,
        lastOnlineAt: now - 12_000,
        lastClicksAt: now - 500,
      }),
      true,
    );
  });

  it("skips a redundant stats request when clicks and online are both fresh", () => {
    const now = 90_000;
    assert.equal(
      shouldFetchStats({
        visible: true,
        inFlight: false,
        now,
        lastOnlineAt: now - 500,
        lastClicksAt: now - 500,
      }),
      false,
    );
  });

  it("updates online count while a click batch is unresolved", () => {
    let clicks = applyStatsSnapshot(createClickEngineState(), 40);
    clicks = recordLocalClick(clicks);
    clicks = takeBatch(clicks, 1, "pending").state;
    clicks = applyStatsSnapshot(clicks, 99);

    assert.equal(clicks.inflight?.batchId, "pending");
    assert.equal(displayedClicks(clicks), 41);
    assert.equal(applyOnlineCount(4, 11), 11);
  });

  it("suspends polling and heartbeats in hidden tabs", () => {
    assert.equal(shouldRunVisibleSync(false), false);
    assert.equal(
      shouldFetchStats({
        visible: false,
        inFlight: false,
        now: 10_000,
        lastOnlineAt: 0,
        lastClicksAt: 0,
      }),
      false,
    );
    assert.equal(
      shouldSendStandaloneHeartbeat({
        visible: false,
        inFlight: false,
        now: 40_000,
        lastHeartbeatAt: 0,
        force: true,
      }),
      false,
    );
  });

  it("resumes promptly when a tab becomes visible", () => {
    assert.equal(shouldRunVisibleSync(true), true);
    assert.equal(
      shouldFetchStats({
        visible: true,
        inFlight: false,
        now: 10_000,
        lastOnlineAt: 0,
        lastClicksAt: 0,
      }),
      true,
    );
    assert.equal(
      shouldSendStandaloneHeartbeat({
        visible: true,
        inFlight: false,
        now: 10_000,
        lastHeartbeatAt: 9_000,
        force: true,
      }),
      true,
    );
  });

  it("heartbeats on the 30 second cadence", () => {
    assert.equal(PRESENCE_HEARTBEAT_MS, 30_000);
    assert.equal(shouldPiggybackHeartbeat(29_999, 0), false);
    assert.equal(shouldPiggybackHeartbeat(30_000, 0), true);
    assert.equal(
      shouldSendStandaloneHeartbeat({
        visible: true,
        inFlight: false,
        now: 30_000,
        lastHeartbeatAt: 0,
      }),
      true,
    );
  });

  it("falls back to a standalone heartbeat even if clicks are pending", () => {
    assert.equal(
      shouldSendStandaloneHeartbeat({
        visible: true,
        inFlight: false,
        now: 60_000,
        lastHeartbeatAt: 20_000,
      }),
      true,
    );
  });

  it("uses singular and plural visitor wording", () => {
    assert.equal(formatOnlinePresence(null), "— people waiting for Adam");
    assert.equal(formatOnlinePresence(1), "1 person waiting for Adam");
    assert.equal(formatOnlinePresence(2), "2 people waiting for Adam");
  });

  it("keeps active polling near 5 seconds with jitter", () => {
    const delay = pollDelayMs(0, 0.5);
    assert.equal(delay, STATS_POLL_MS);
  });

  it("preserves instantaneous local click feedback", () => {
    let state = applyStatsSnapshot(createClickEngineState(), 7);
    state = recordLocalClick(state);
    assert.equal(displayedClicks(state), 8);
    state = takeBatch(state, 1, "batch").state;
    state = applyClickAck(state, { batchId: "batch", clicks: 8 });
    assert.equal(displayedClicks(state), 8);
  });
});
