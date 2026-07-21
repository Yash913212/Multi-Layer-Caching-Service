import { createClient } from 'redis';
import { config } from '../config/config.js';

let redisClient = null;
let isConnected = false;

export async function initRedis() {
  const url = config.redisUrl;
  console.log(`Connecting to Redis at: ${url}`);
  
  redisClient = createClient({ url });

  redisClient.on('error', (err) => {
    console.error('Redis Client Error:', err.message);
    isConnected = false;
  });

  redisClient.on('connect', () => {
    console.log('Redis Client connecting...');
  });

  redisClient.on('ready', () => {
    console.log('Redis Client connected and ready.');
    isConnected = true;
  });

  redisClient.on('end', () => {
    console.log('Redis connection closed.');
    isConnected = false;
  });

  try {
    await redisClient.connect();
  } catch (err) {
    console.error('Failed to establish initial Redis connection. Redis functionality may be limited/disabled.', err.message);
    isConnected = false;
  }
}

/**
 * Retrieve a value from Redis (L2)
 * @param {string} key
 * @returns {Promise<any|null>}
 */
export async function getL2(key) {
  if (!isConnected || !redisClient) {
    return null;
  }
  try {
    const data = await redisClient.get(key);
    if (!data) return null;
    return JSON.parse(data);
  } catch (err) {
    console.error(`Error reading from L2 (Redis) for key ${key}:`, err.message);
    return null;
  }
}

/**
 * Write a value to Redis (L2) with TTL
 * @param {string} key
 * @param {any} value
 * @param {number} ttlSeconds
 */
export async function putL2(key, value, ttlSeconds = 30) {
  if (!isConnected || !redisClient) {
    return;
  }
  try {
    const serializedValue = JSON.stringify(value);
    await redisClient.set(key, serializedValue, {
      EX: ttlSeconds
    });
  } catch (err) {
    console.error(`Error writing to L2 (Redis) for key ${key}:`, err.message);
  }
}

/**
 * Attempt to acquire a distributed lock in Redis for a specific key
 * @param {string} key
 * @param {number} ttlMs
 * @returns {Promise<boolean>}
 */
export async function acquireLock(key, ttlMs = 5000) {
  if (!isConnected || !redisClient) {
    // If Redis is not connected, we cannot acquire the lock, so we act as if we failed
    // or we bypass lock protection (but for stampede protection, we should return false)
    return false;
  }
  try {
    const lockKey = `lock:${key}`;
    const result = await redisClient.set(lockKey, 'true', {
      NX: true,
      PX: ttlMs
    });
    return result === 'OK';
  } catch (err) {
    console.error(`Error acquiring Redis lock for key ${key}:`, err.message);
    return false;
  }
}

/**
 * Release a distributed lock in Redis
 * @param {string} key
 */
export async function releaseLock(key) {
  if (!isConnected || !redisClient) {
    return;
  }
  try {
    const lockKey = `lock:${key}`;
    await redisClient.del(lockKey);
  } catch (err) {
    console.error(`Error releasing Redis lock for key ${key}:`, err.message);
  }
}

export function isRedisConnected() {
  return isConnected;
}

export function getRawRedisClient() {
  return redisClient;
}
