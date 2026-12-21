import { CLICK_BATCH_SCRIPT, PRESENCE_SCRIPT, RATE_LIMIT_SCRIPT } from "../src/lib/scripts";
import type { RedisEvalClient } from "../src/lib/redis-types";

type ZSet = Map<string, number>;

export class MockRedis implements RedisEvalClient {
  strings = new Map<string, string>();
  expires = new Map<string, number>();
  zsets = new Map<string, ZSet>();
  evalCount = 0;
  commandCount = 0;
  failNext = false;
  private chain: Promise<unknown> = Promise.resolve();

  private now(): number {
    return Date.now();
  }

  private alive(key: string): boolean {
    const expiry = this.expires.get(key);
    if (expiry !== undefined && expiry <= this.now()) {
      this.strings.delete(key);
      this.expires.delete(key);
      return false;
    }
    return this.strings.has(key);
  }

  async get(key: string): Promise<string | null> {
    this.commandCount += 1;
    this.throwIfNeeded();
    return this.alive(key) ? (this.strings.get(key) ?? null) : null;
  }

  async zcount(
    key: string,
    min: number | string,
    max: number | string,
  ): Promise<number> {
    this.commandCount += 1;
    this.throwIfNeeded();
    const set = this.zsets.get(key);
    if (!set) {
      return 0;
    }

    const minScore = min === "-inf" ? Number.NEGATIVE_INFINITY : Number(min);
    const maxScore = max === "+inf" ? Number.POSITIVE_INFINITY : Number(max);
    let count = 0;
    for (const score of set.values()) {
      if (score >= minScore && score <= maxScore) {
        count += 1;
      }
    }
    return count;
  }

  async zremrangebyscore(
    key: string,
    min: number | string,
    max: number | string,
  ): Promise<number> {
    this.commandCount += 1;
    this.throwIfNeeded();
    const set = this.zsets.get(key);
    if (!set) {
      return 0;
    }

    const minScore = min === "-inf" ? Number.NEGATIVE_INFINITY : Number(min);
    const maxScore = max === "+inf" ? Number.POSITIVE_INFINITY : Number(max);
    let removed = 0;
    for (const [member, score] of set.entries()) {
      if (score >= minScore && score <= maxScore) {
        set.delete(member);
        removed += 1;
      }
    }
    return removed;
  }

  async eval<T>(
    script: string,
    keys: string[],
    args: Array<string | number>,
  ): Promise<T> {
    const run = this.chain.then(() => this.evalNow<T>(script, keys, args));
    this.chain = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  private async evalNow<T>(
    script: string,
    keys: string[],
    args: Array<string | number>,
  ): Promise<T> {
    this.evalCount += 1;
    this.throwIfNeeded();

    if (script === RATE_LIMIT_SCRIPT) {
      this.commandCount += 1;
      const key = keys[0]!;
      const windowSeconds = Number(args[0]);
      const current = this.alive(key) ? Number(this.strings.get(key) ?? "0") : 0;
      const next = current + 1;
      this.strings.set(key, String(next));
      if (next === 1) {
        this.commandCount += 1;
        this.expires.set(key, this.now() + windowSeconds * 1000);
      }
      return next as T;
    }

    if (script === CLICK_BATCH_SCRIPT) {
      const clicksKey = keys[0]!;
      const batchKey = keys[1]!;
      const presenceKey = keys[2]!;
      const clicks = Number(args[0]);
      const ttl = Number(args[1]);
      const sessionId = String(args[2]);
      const nowMs = Number(args[3]);
      const heartbeat = String(args[4]) === "1";
      const minScore = Number(args[5]);

      this.commandCount += 1;
      const claimed = !this.alive(batchKey);
      if (claimed) {
        this.strings.set(batchKey, "1");
        this.expires.set(batchKey, this.now() + ttl * 1000);
        this.commandCount += 1;
        const total = Number(this.strings.get(clicksKey) ?? "0") + clicks;
        this.strings.set(clicksKey, String(total));
        let online = -1;
        if (heartbeat) {
          this.commandCount += 1;
          const set = this.zsets.get(presenceKey) ?? new Map();
          set.set(sessionId, nowMs);
          this.zsets.set(presenceKey, set);
          online = await this.zcount(presenceKey, minScore, "+inf");
        }
        return [total, 1, online] as T;
      }

      this.commandCount += 1;
      const current = Number(this.strings.get(clicksKey) ?? "0");
      return [current, 0, -1] as T;
    }

    if (script === PRESENCE_SCRIPT) {
      const key = keys[0]!;
      const nowMs = Number(args[0]);
      const sessionId = String(args[1]);
      const trim = String(args[2]) === "1";
      const trimMax = Number(args[3]);
      const minScore = Number(args[4]);
      const set = this.zsets.get(key) ?? new Map();
      this.commandCount += 1;
      set.set(sessionId, nowMs);
      this.zsets.set(key, set);
      if (trim) {
        await this.zremrangebyscore(key, "-inf", trimMax);
      }
      return (await this.zcount(key, minScore, "+inf")) as T;
    }

    throw new Error("Unknown script");
  }

  private throwIfNeeded() {
    if (this.failNext) {
      this.failNext = false;
      throw new Error("REDIS_UNAVAILABLE");
    }
  }
}
