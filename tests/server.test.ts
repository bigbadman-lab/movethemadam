import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";

import { applyClickBatch } from "../src/lib/clicks";
import { getRedisNamespace, redisKey } from "../src/lib/namespace";
import { countPresence, recordPresence } from "../src/lib/presence";
import { consumeRateLimit } from "../src/lib/rate-limit";
import { readPublicStats } from "../src/lib/stats";
import {
  parseClickPayload,
  parsePresencePayload,
} from "../src/lib/validation";
import { MockRedis } from "./mock-redis";

const originalVercelEnv = process.env.VERCEL_ENV;

afterEach(() => {
  if (originalVercelEnv === undefined) {
    delete process.env.VERCEL_ENV;
  } else {
    process.env.VERCEL_ENV = originalVercelEnv;
  }
});

describe("namespace isolation", () => {
  it("uses production, preview, and development prefixes", () => {
    assert.equal(getRedisNamespace("production"), "mta:prod:");
    assert.equal(getRedisNamespace("preview"), "mta:preview:");
    assert.equal(getRedisNamespace("development"), "mta:dev:");
    assert.equal(getRedisNamespace(undefined), "mta:dev:");
  });

  it("does not use production keys outside production", () => {
    process.env.VERCEL_ENV = "preview";
    assert.equal(redisKey("clicks"), "mta:preview:clicks");
    process.env.VERCEL_ENV = undefined;
    assert.notEqual(redisKey("clicks"), "mta:prod:clicks");
  });
});

describe("validation", () => {
  it("accepts a valid click payload", () => {
    const payload = parseClickPayload({
      batchId: "11111111-1111-4111-8111-111111111111",
      sessionId: "22222222-2222-4222-8222-222222222222",
      clicks: 12,
      heartbeat: true,
    });
    assert.equal(payload?.clicks, 12);
  });

  it("rejects invalid click payloads", () => {
    assert.equal(
      parseClickPayload({
        batchId: "nope",
        sessionId: "22222222-2222-4222-8222-222222222222",
        clicks: 1,
      }),
      null,
    );
    assert.equal(
      parseClickPayload({
        batchId: "11111111-1111-4111-8111-111111111111",
        sessionId: "22222222-2222-4222-8222-222222222222",
        clicks: 1.5,
      }),
      null,
    );
    assert.equal(
      parseClickPayload({
        batchId: "11111111-1111-4111-8111-111111111111",
        sessionId: "22222222-2222-4222-8222-222222222222",
        clicks: 101,
      }),
      null,
    );
    assert.equal(
      parseClickPayload({
        batchId: "11111111-1111-4111-8111-111111111111",
        sessionId: "22222222-2222-4222-8222-222222222222",
        clicks: 1,
        extra: true,
      }),
      null,
    );
  });

  it("rejects invalid presence payloads", () => {
    assert.equal(parsePresencePayload({ sessionId: "bad" }), null);
    assert.equal(
      parsePresencePayload({
        sessionId: "22222222-2222-4222-8222-222222222222",
        extra: 1,
      }),
      null,
    );
  });
});

describe("click batches", () => {
  it("increments atomically and deduplicates retries", async () => {
    process.env.VERCEL_ENV = "development";
    const redis = new MockRedis();
    const batchId = "11111111-1111-4111-8111-111111111111";
    const sessionId = "22222222-2222-4222-8222-222222222222";

    const first = await applyClickBatch(redis, {
      batchId,
      sessionId,
      clicks: 15,
      heartbeat: false,
    });
    const duplicate = await applyClickBatch(redis, {
      batchId,
      sessionId,
      clicks: 15,
      heartbeat: false,
    });

    assert.equal(first.clicks, 15);
    assert.equal(first.accepted, true);
    assert.equal(duplicate.clicks, 15);
    assert.equal(duplicate.accepted, false);

    const heartbeat = await applyClickBatch(redis, {
      batchId: "44444444-4444-4444-8444-444444444444",
      sessionId,
      clicks: 2,
      heartbeat: true,
    });
    assert.equal(heartbeat.clicks, 17);
    assert.equal(heartbeat.online, 1);
  });

  it("handles concurrent unique batches", async () => {
    process.env.VERCEL_ENV = "development";
    const redis = new MockRedis();
    const sessionId = "22222222-2222-4222-8222-222222222222";

    const [a, b] = await Promise.all([
      applyClickBatch(redis, {
        batchId: "11111111-1111-4111-8111-111111111111",
        sessionId,
        clicks: 10,
        heartbeat: false,
      }),
      applyClickBatch(redis, {
        batchId: "33333333-3333-4333-8333-333333333333",
        sessionId,
        clicks: 7,
        heartbeat: false,
      }),
    ]);

    const stats = await readPublicStats(redis);
    assert.equal(stats.clicks, 17);
    assert.equal(a.accepted, true);
    assert.equal(b.accepted, true);
  });

  it("surfaces Redis failure", async () => {
    const redis = new MockRedis();
    redis.failNext = true;
    await assert.rejects(() =>
      applyClickBatch(redis, {
        batchId: "11111111-1111-4111-8111-111111111111",
        sessionId: "22222222-2222-4222-8222-222222222222",
        clicks: 1,
        heartbeat: false,
      }),
    );
  });
});

describe("presence and rate limits", () => {
  it("counts recent members and expires stale ones", async () => {
    process.env.VERCEL_ENV = "development";
    const redis = new MockRedis();
    const now = 1_000_000;
    await recordPresence(redis, "33333333-3333-4333-8333-333333333333", {
      nowMs: now - 61_000,
      trim: false,
    });
    await recordPresence(redis, "22222222-2222-4222-8222-222222222222", {
      nowMs: now,
      trim: true,
    });

    const online = await countPresence(redis, now);
    assert.equal(online, 1);
    const stats = await readPublicStats(redis, now);
    assert.equal(stats.online, 1);
  });

  it("expires presence after 60 seconds", async () => {
    process.env.VERCEL_ENV = "development";
    const redis = new MockRedis();
    const now = 2_000_000;
    await recordPresence(redis, "22222222-2222-4222-8222-222222222222", {
      nowMs: now - 60_000,
      trim: false,
    });
    assert.equal(await countPresence(redis, now), 1);

    await recordPresence(redis, "22222222-2222-4222-8222-222222222222", {
      nowMs: now - 60_001,
      trim: false,
    });
    assert.equal(await countPresence(redis, now), 0);
  });

  it("does not multiply presence across tabs that share one identity", async () => {
    process.env.VERCEL_ENV = "development";
    const redis = new MockRedis();
    const sessionId = "22222222-2222-4222-8222-222222222222";
    await recordPresence(redis, sessionId, { nowMs: 3_000_000, trim: false });
    await recordPresence(redis, sessionId, { nowMs: 3_000_500, trim: false });
    assert.equal(await countPresence(redis, 3_000_500), 1);
  });

  it("enforces click rate limits", async () => {
    process.env.VERCEL_ENV = "development";
    const redis = new MockRedis();
    let allowed = 0;
    for (let i = 0; i < 5; i += 1) {
      const result = await consumeRateLimit(redis, "clicks", "abc", 3);
      if (result.allowed) {
        allowed += 1;
      }
    }
    assert.equal(allowed, 3);
  });
});
