import IORedis from 'ioredis';

const tlsEnabled = String(process.env.REDIS_TLS || '').toLowerCase() === 'true';

export const redisConnection = new IORedis({
  host: process.env.REDIS_HOST,     // primary endpoint (not config endpoint)
  port: Number(process.env.REDIS_PORT || 6379),
  maxRetriesPerRequest: null,
  enableReadyCheck: false,
  ...(tlsEnabled ? { tls: {} } : {})
});