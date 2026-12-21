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
