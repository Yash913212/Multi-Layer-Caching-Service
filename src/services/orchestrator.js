import { LRUCache } from '../cache/lru.js';
import { getL2, putL2, acquireLock, releaseLock } from '../cache/redis.js';
import { fetchFromOracle } from './oracle.js';
import { config } from '../config/config.js';
import { metrics } from '../config/metrics.js';

// Instantiate L1 LRU Cache with configured capacity
export const l1Cache = new LRUCache(config.l1Capacity);

/**
 * Orchestrate data retrieval from L1, L2, or Oracle with Stampede Protection
 * @param {string} key
 * @param {boolean} bypassCache
 * @returns {Promise<any>}
 */
export async function getData(key, bypassCache = false) {
  if (bypassCache) {
    console.log(`[Orchestrator] Cache bypass requested for key: "${key}"`);
    const payload = await fetchFromOracle(key);
    
    // Write-through update path
    await putL2(key, payload, 30);
    l1Cache.put(key, payload);
    
    return payload;
  }

  // 1. Query L1 Cache
  const l1Value = l1Cache.get(key);
  if (l1Value !== null) {
    console.log(`[Orchestrator] L1 Cache HIT for key: "${key}"`);
    metrics.l1_hits++;
    return l1Value;
  }
  console.log(`[Orchestrator] L1 Cache MISS for key: "${key}"`);

  // 2. Query L2 Cache (Redis)
  const l2Value = await getL2(key);
  if (l2Value !== null) {
    console.log(`[Orchestrator] L2 Cache HIT for key: "${key}"`);
    metrics.l2_hits++;
    
    // Promote to L1
    l1Cache.put(key, l2Value);
    return l2Value;
  }
  console.log(`[Orchestrator] L2 Cache MISS for key: "${key}"`);

  // 3. Cache Stampede Protection (Distributed Locking)
  // Attempt to acquire lock
  const lockAcquired = await acquireLock(key, 5000); // 5 seconds lock TTL

  if (lockAcquired) {
    console.log(`[Orchestrator] Lock ACQUIRED for key: "${key}". Fetching from Oracle.`);
    try {
      const payload = await fetchFromOracle(key);
      
      // Write-through update path
      await putL2(key, payload, 30);
      l1Cache.put(key, payload);
      
      return payload;
    } finally {
      // Release lock
      await releaseLock(key);
      console.log(`[Orchestrator] Lock RELEASED for key: "${key}"`);
    }
  }

  // 4. Lock failed - Wait and Retry loop
  console.log(`[Orchestrator] Lock FAILED for key: "${key}". Entering wait-and-retry loop.`);
  
  let attempts = 0;
  const maxAttempts = 50; // 50 * 100ms = 5 seconds max wait
  
  while (attempts < maxAttempts) {
    await new Promise((resolve) => setTimeout(resolve, 100));
    
    // Re-check L1 Cache
    const checkL1 = l1Cache.get(key);
    if (checkL1 !== null) {
      console.log(`[Orchestrator] L1 Cache HIT during wait-and-retry for key: "${key}"`);
      metrics.stampedes_prevented++;
      return checkL1;
    }

    // Re-check L2 Cache (Redis)
    const checkL2 = await getL2(key);
    if (checkL2 !== null) {
      console.log(`[Orchestrator] L2 Cache HIT during wait-and-retry for key: "${key}". Promoting to L1.`);
      metrics.stampedes_prevented++;
      l1Cache.put(key, checkL2); // Promote to L1
      return checkL2;
    }

    // Attempt to acquire the lock again in case the owner crashed or lock expired
    const retryLock = await acquireLock(key, 5000);
    if (retryLock) {
      console.log(`[Orchestrator] Lock ACQUIRED on retry for key: "${key}". Fetching from Oracle.`);
      try {
        const payload = await fetchFromOracle(key);
        await putL2(key, payload, 30);
        l1Cache.put(key, payload);
        return payload;
      } finally {
        await releaseLock(key);
      }
    }

    attempts++;
  }

  // Fallback: If we timed out, fetch from Oracle directly to ensure response
  console.warn(`[Orchestrator] Lock wait timed out for key: "${key}". Fetching from Oracle directly as fallback.`);
  const payload = await fetchFromOracle(key);
  await putL2(key, payload, 30);
  l1Cache.put(key, payload);
  return payload;
}
