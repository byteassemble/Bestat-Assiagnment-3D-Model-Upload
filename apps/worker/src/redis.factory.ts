import IORedis, { RedisOptions } from 'ioredis';

/** Duplicate of apps/api redis.factory — kept here so worker runs standalone. */
export function createRedisConnection(extra: RedisOptions = {}): IORedis {
  const url = process.env.REDIS_URL;
  if (url && url.length > 0) {
    return new IORedis(url, extra);
  }

  const useTls = (process.env.REDIS_TLS ?? '').toLowerCase() === 'true';
  return new IORedis({
    host: process.env.REDIS_HOST ?? 'localhost',
    port: Number(process.env.REDIS_PORT ?? 6379),
    username: process.env.REDIS_USERNAME || undefined,
    password: process.env.REDIS_PASSWORD || undefined,
    tls: useTls ? {} : undefined,
    ...extra,
  });
}
