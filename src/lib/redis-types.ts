export type RedisEvalClient = {
  eval: <T>(
    script: string,
    keys: string[],
    args: Array<string | number>,
  ) => Promise<T>;
  get: (key: string) => Promise<unknown>;
  zcount: (
    key: string,
    min: number | string,
    max: number | string,
  ) => Promise<number>;
  zremrangebyscore: (
    key: string,
    min: number | string,
    max: number | string,
  ) => Promise<number>;
};
