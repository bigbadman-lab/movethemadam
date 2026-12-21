export type RedisNamespace = "mta:prod:" | "mta:preview:" | "mta:dev:";

export function getRedisNamespace(
  vercelEnv = process.env.VERCEL_ENV,
): RedisNamespace {
  if (vercelEnv === "production") {
    return "mta:prod:";
  }

  if (vercelEnv === "preview") {
    return "mta:preview:";
  }

  return "mta:dev:";
}

export function redisKey(suffix: string, namespace = getRedisNamespace()): string {
  return `${namespace}${suffix}`;
}

export function getActivityChannel(
  vercelEnv = process.env.VERCEL_ENV ?? process.env.NEXT_PUBLIC_VERCEL_ENV,
): string {
  if (vercelEnv === "production") {
    return "mta-prod-activity";
  }

  if (vercelEnv === "preview") {
    return "mta-preview-activity";
  }

  return "mta-dev-activity";
}
