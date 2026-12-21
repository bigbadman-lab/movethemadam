import "server-only";

function readRequired(name: string): string {
  const value = process.env[name]?.trim();

  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }

  return value;
}

function parseUrl(name: string, value: string): string {
  try {
    return new URL(value).toString().replace(/\/$/, "");
  } catch {
    throw new Error(`Invalid URL in environment variable: ${name}`);
  }
}

export function getSiteUrl(): string {
  return parseUrl("SITE_URL", readRequired("SITE_URL"));
}

export function getRedisEnv(): { redisUrl: string; redisToken: string } {
  return {
    redisUrl: parseUrl(
      "UPSTASH_REDIS_REST_URL",
      readRequired("UPSTASH_REDIS_REST_URL"),
    ),
    redisToken: readRequired("UPSTASH_REDIS_REST_TOKEN"),
  };
}
