import { config } from '../src/config/config.js';

async function runTest() {
  const baseUrl = `http://localhost:${config.port}`;
  console.log(`Starting Integration Test on ${baseUrl}...`);

  try {
    // 1. Reset metrics
    console.log('Resetting metrics...');
    const resetRes = await fetch(`${baseUrl}/metrics/reset`, { method: 'POST' });
    if (!resetRes.ok) {
      throw new Error(`Failed to reset metrics: ${resetRes.statusText}`);
    }
    const resetJson = await resetRes.json();
    console.log('Metrics reset completed:', resetJson.metrics);

    // 2. Fire 10 concurrent requests for the same missing key
    const testKey = `stampede_integration_${Date.now()}`;
    console.log(`Firing 10 concurrent requests for key: "${testKey}"...`);

    const start = Date.now();
    const requests = Array.from({ length: 10 }).map(async (_, idx) => {
      const res = await fetch(`${baseUrl}/data/${testKey}`);
      if (!res.ok) {
        throw new Error(`Request #${idx + 1} failed: ${res.statusText}`);
      }
      const data = await res.json();
      return { idx: idx + 1, data };
    });

    const results = await Promise.all(requests);
    const duration = Date.now() - start;
    console.log(`All requests completed in ${duration}ms.`);

    // 3. Verify all responses are identical
    const firstPayload = results[0].data.data;
    const allIdentical = results.every(r => r.data.data === firstPayload);
    if (!allIdentical) {
      console.error('FAIL: Not all requests returned the identical data payload!');
      process.exit(1);
    }
    console.log('PASS: All 10 requests returned identical payloads.');

    // 4. Check metrics
    const metricsRes = await fetch(`${baseUrl}/metrics`);
    if (!metricsRes.ok) {
      throw new Error(`Failed to retrieve metrics: ${metricsRes.statusText}`);
    }
    const metrics = await metricsRes.json();
    console.log('Current Metrics:', metrics);

    // 5. Assertions
    const expectedMisses = 1;
    const expectedStampedes = 9;

    let passed = true;
    if (metrics.cache_misses !== expectedMisses) {
      console.error(`FAIL: Expected exactly ${expectedMisses} cache_miss, got ${metrics.cache_misses}`);
      passed = false;
    } else {
      console.log(`PASS: cache_misses is exactly ${expectedMisses}.`);
    }

    if (metrics.stampedes_prevented !== expectedStampedes) {
      console.error(`FAIL: Expected exactly ${expectedStampedes} stampedes_prevented, got ${metrics.stampedes_prevented}`);
      passed = false;
    } else {
      console.log(`PASS: stampedes_prevented is exactly ${expectedStampedes}.`);
    }

    if (passed) {
      console.log('\n=========================================');
      console.log('  ALL INTEGRATION TESTS PASSED SUCCESSFULLY!  ');
      console.log('=========================================');
      process.exit(0);
    } else {
      console.log('\n=========================================');
      console.log('           INTEGRATION TESTS FAILED!     ');
      console.log('=========================================');
      process.exit(1);
    }
  } catch (err) {
    console.error('Error running integration test:', err.message);
    process.exit(1);
  }
}

runTest();
