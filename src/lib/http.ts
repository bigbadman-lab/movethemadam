import { MAX_REQUEST_BODY_BYTES } from "@/lib/constants";

export function jsonResponse(
  body: unknown,
  status: number,
  headers?: HeadersInit,
): Response {
  return Response.json(body, {
    status,
    headers: {
      "Cache-Control": "no-store",
      ...headers,
    },
  });
}

export async function readBoundedJson(
  request: Request,
): Promise<{ ok: true; value: unknown } | { ok: false; status: number }> {
  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().includes("application/json")) {
    return { ok: false, status: 415 };
  }

  const declaredLength = request.headers.get("content-length");
  if (declaredLength) {
    const length = Number(declaredLength);
    if (!Number.isFinite(length) || length > MAX_REQUEST_BODY_BYTES) {
      return { ok: false, status: 413 };
    }
  }

  const buffer = await request.arrayBuffer();
  if (buffer.byteLength > MAX_REQUEST_BODY_BYTES) {
    return { ok: false, status: 413 };
  }

  try {
    const text = new TextDecoder().decode(buffer);
    return { ok: true, value: JSON.parse(text) as unknown };
  } catch {
    return { ok: false, status: 400 };
  }
}

export function isSameOriginRequest(request: Request): boolean {
  const requestUrl = new URL(request.url);
  const allowedHosts = new Set<string>([requestUrl.host]);
  const siteUrl = process.env.SITE_URL;

  if (siteUrl) {
    try {
      allowedHosts.add(new URL(siteUrl).host);
    } catch {
      // Ignore invalid SITE_URL here; env validation happens elsewhere.
    }
  }

  const origin = request.headers.get("origin");
  if (origin) {
    try {
      return allowedHosts.has(new URL(origin).host);
    } catch {
      return false;
    }
  }

  const referer = request.headers.get("referer");
  if (referer) {
    try {
      return allowedHosts.has(new URL(referer).host);
    } catch {
      return false;
    }
  }

  return false;
}

export function getClientIp(request: Request): string {
  const vercelForwarded = request.headers.get("x-vercel-forwarded-for");
  const forwarded = request.headers.get("x-forwarded-for");
  const realIp = request.headers.get("x-real-ip");
  const raw = vercelForwarded ?? forwarded ?? realIp ?? "unknown";
  return raw.split(",")[0]?.trim() || "unknown";
}

export async function hashIdentifier(value: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value),
  );

  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("")
    .slice(0, 32);
}
