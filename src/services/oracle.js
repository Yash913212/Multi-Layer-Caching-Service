import { metrics } from '../config/metrics.js';

// Simulated slow backend database / external API
export async function fetchFromOracle(key) {
  console.log(`[Oracle] Fetching data for key: "${key}"...`);
  
  // Track/increment cache misses whenever Oracle is called
  metrics.cache_misses++;
  
  // Simulate slow network/DB latency (exactly 2.0 seconds)
  await new Promise((resolve) => setTimeout(resolve, 2000));
  
  const payload = `Simulated_Data_Payload_For_${key}`;
  console.log(`[Oracle] Completed fetch for key: "${key}"`);
  
  return payload;
}
