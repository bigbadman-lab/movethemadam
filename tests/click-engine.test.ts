import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  applyClickAck,
  applyStatsSnapshot,
  createClickEngineState,
  displayedClicks,
  expireInflight,
  markRetry,
  recordLocalClick,
  takeBatch,
} from "../src/lib/client/click-engine";
import { MAX_PENDING_CLICKS, RETRY_LIFETIME_MS } from "../src/lib/constants";

describe("click engine", () => {
  it("increments locally and immediately", () => {
    let state = createClickEngineState();
    state = applyStatsSnapshot(state, 50);
    state = recordLocalClick(state);
    state = recordLocalClick(state);
    assert.equal(displayedClicks(state), 52);
  });

  it("records 100 rapid local clicks", () => {
    let state = applyStatsSnapshot(createClickEngineState(), 10);
    for (let i = 0; i < 100; i += 1) {
      state = recordLocalClick(state);
    }
    assert.equal(state.unsent, 100);
    assert.equal(displayedClicks(state), 110);
  });

  it("does not take an empty batch", () => {
    const state = applyStatsSnapshot(createClickEngineState(), 10);
    const taken = takeBatch(state, Date.now(), "batch-1");
    assert.equal(taken.batch, null);
  });

  it("splits queues into bounded batches", () => {
    let state = applyStatsSnapshot(createClickEngineState(), 0);
    for (let i = 0; i < 140; i += 1) {
      state = recordLocalClick(state);
    }
    const first = takeBatch(state, 1, "batch-a");
    assert.equal(first.batch?.clicks, 100);
    assert.equal(first.state.unsent, 40);
  });

  it("does not double-count cached stats during an unresolved batch", () => {
    let state = applyStatsSnapshot(createClickEngineState(), 100);
    for (let i = 0; i < 15; i += 1) {
      state = recordLocalClick(state);
    }
    state = takeBatch(state, 1, "batch-15").state;
    assert.equal(displayedClicks(state), 115);

    state = applyStatsSnapshot(state, 115);
    assert.equal(displayedClicks(state), 115);

    state = applyClickAck(state, { batchId: "batch-15", clicks: 115 });
    assert.equal(displayedClicks(state), 115);
  });

  it("ignores stale cached totals", () => {
    let state = applyStatsSnapshot(createClickEngineState(), 200);
    state = applyStatsSnapshot(state, 150);
    assert.equal(state.serverTotal, 200);
  });

  it("ignores out-of-order acknowledgements", () => {
    let state = applyStatsSnapshot(createClickEngineState(), 10);
    state = recordLocalClick(state);
    state = takeBatch(state, 1, "current").state;
    state = applyClickAck(state, { batchId: "other", clicks: 99 });
    assert.equal(state.inflight?.batchId, "current");
    assert.equal(displayedClicks(state), 11);
  });

  it("expires unresolved batches after the retry lifetime", () => {
    let state = applyStatsSnapshot(createClickEngineState(), 10);
    state = recordLocalClick(state);
    state = takeBatch(state, 1_000, "late").state;
    state = markRetry(state, 1_000 + RETRY_LIFETIME_MS);
    assert.equal(state.inflight, null);
    assert.equal(displayedClicks(state), 10);
    assert.equal(state.delayed, true);
  });

  it("bounds the pending queue", () => {
    let state = applyStatsSnapshot(createClickEngineState(), 0);
    for (let i = 0; i < MAX_PENDING_CLICKS + 5; i += 1) {
      state = recordLocalClick(state);
    }
    assert.equal(state.unsent, MAX_PENDING_CLICKS);
    assert.equal(state.overflowed, 5);
  });

  it("does not apply a delayed acknowledgement twice after a newer snapshot", () => {
    let state = applyStatsSnapshot(createClickEngineState(), 100);
    for (let i = 0; i < 15; i += 1) {
      state = recordLocalClick(state);
    }
    state = takeBatch(state, 1, "batch-15").state;
    state = applyStatsSnapshot(state, 140);
    assert.equal(displayedClicks(state), 115);
    state = applyClickAck(state, { batchId: "batch-15", clicks: 140 });
    assert.equal(displayedClicks(state), 140);
  });

  it("drops expired inflight clicks honestly", () => {
    let state = applyStatsSnapshot(createClickEngineState(), 8);
    state = recordLocalClick(state);
    state = takeBatch(state, 1, "gone").state;
    state = expireInflight(state);
    assert.equal(displayedClicks(state), 8);
  });
});
