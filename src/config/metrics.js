// Global metrics tracker
export const metrics = {
  l1_hits: 0,
  l2_hits: 0,
  cache_misses: 0,
  stampedes_prevented: 0,
  l1_evictions: 0
};

// Helper function to reset metrics (optional, useful for testing)
export function resetMetrics() {
  metrics.l1_hits = 0;
  metrics.l2_hits = 0;
  metrics.cache_misses = 0;
  metrics.stampedes_prevented = 0;
  metrics.l1_evictions = 0;
}
