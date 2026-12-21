import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { handleClicksPost, handlePresencePost } from "../src/lib/api";
import {
  getClientIp,
  isSameOriginRequest,
  readBoundedJson,
} from "../src/lib/http";

function jsonRequest(
  url: string,
  body: unknown,
  headers: Record<string, string> = {},
): Request {
  return new Request(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: "http://localhost:3000",
      ...headers,
    },
    body: JSON.stringify(body),
  });
}

describe("http guards", () => {
  it("accepts same-origin requests and rejects others", () => {
    const same = new Request("http://localhost:3000/api/clicks", {
      headers: { origin: "http://localhost:3000" },
    });
    const cross = new Request("http://localhost:3000/api/clicks", {
      headers: { origin: "https://evil.example" },
    });
    assert.equal(isSameOriginRequest(same), true);
    assert.equal(isSameOriginRequest(cross), false);
  });

  it("reads bounded JSON and rejects oversized bodies", async () => {
    const ok = await readBoundedJson(
      jsonRequest("http://localhost:3000/api/clicks", { clicks: 1 }),
    );
    assert.equal(ok.ok, true);

    const oversized = await readBoundedJson(
      new Request("http://localhost:3000/api/clicks", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "content-length": "5000",
        },
        body: JSON.stringify({ clicks: 1 }),
      }),
    );
    assert.equal(oversized.ok, false);
    if (!oversized.ok) {
      assert.equal(oversized.status, 413);
    }
  });

  it("prefers trusted Vercel client IP headers", () => {
    const request = new Request("http://localhost:3000/api/clicks", {
      headers: {
        "x-vercel-forwarded-for": "203.0.113.10, 10.0.0.1",
        "x-forwarded-for": "198.51.100.20",
      },
    });
    assert.equal(getClientIp(request), "203.0.113.10");
  });

  it("rejects invalid click and presence requests before Redis", async () => {
    const forbidden = await handleClicksPost(
      jsonRequest(
        "http://localhost:3000/api/clicks",
        {
          batchId: "11111111-1111-4111-8111-111111111111",
          sessionId: "22222222-2222-4222-8222-222222222222",
          clicks: 1,
        },
        { origin: "https://evil.example" },
      ),
    );
    assert.equal(forbidden.status, 403);

    const invalid = await handleClicksPost(
      jsonRequest("http://localhost:3000/api/clicks", {
        batchId: "nope",
        sessionId: "22222222-2222-4222-8222-222222222222",
        clicks: 1,
      }),
    );
    assert.equal(invalid.status, 400);

    const invalidPresence = await handlePresencePost(
      jsonRequest("http://localhost:3000/api/presence", { sessionId: "bad" }),
    );
    assert.equal(invalidPresence.status, 400);
  });
});
