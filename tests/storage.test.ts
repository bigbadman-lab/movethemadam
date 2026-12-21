import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";

import {
  addPersonalClicks,
  readPersonalClicks,
  readSessionId,
} from "../src/lib/client/storage";

const originalWindow = globalThis.window;
const originalLocalStorage = globalThis.localStorage;

function installMemoryStorage(options?: { fail?: boolean }) {
  const store = new Map<string, string>();
  const localStorage = {
    getItem(key: string) {
      if (options?.fail) {
        throw new Error("storage blocked");
      }
      return store.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      if (options?.fail) {
        throw new Error("storage blocked");
      }
      store.set(key, value);
    },
  };

  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: globalThis,
  });
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: localStorage,
  });

  return store;
}

afterEach(() => {
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: originalWindow,
  });
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: originalLocalStorage,
  });
});

describe("personal storage", () => {
  it("survives missing storage without throwing", () => {
    Object.defineProperty(globalThis, "window", {
      configurable: true,
      value: undefined,
    });
    assert.equal(typeof readSessionId(), "string");
    assert.equal(readPersonalClicks(), 0);
    assert.equal(addPersonalClicks(3), 3);
  });

  it("persists returning visitor identity and personal clicks", () => {
    installMemoryStorage();
    const first = readSessionId();
    addPersonalClicks(4);
    assert.equal(readSessionId(), first);
    assert.equal(readPersonalClicks(), 4);
  });

  it("handles storage failures gracefully", () => {
    installMemoryStorage({ fail: true });
    assert.equal(typeof readSessionId(), "string");
    assert.equal(readPersonalClicks(), 0);
    assert.equal(addPersonalClicks(2), 2);
  });

  it("shares one session id across simulated tabs", () => {
    installMemoryStorage();
    const tabA = readSessionId();
    const tabB = readSessionId();
    assert.equal(tabA, tabB);
  });
});
