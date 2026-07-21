import express from 'express';
import cors from 'cors';
import { config } from '../config/config.js';
import { initRedis, isRedisConnected } from '../cache/redis.js';
import { getData, l1Cache } from '../services/orchestrator.js';
import { metrics, resetMetrics } from '../config/metrics.js';

const app = express();

app.use(cors());
app.use(express.json());

// Serve dashboard static files
app.use(express.static('src/api/public'));

// Primary Data Retrieve Endpoint
app.get('/data/:key', async (req, res) => {
  const { key } = req.params;
  const bypassCache = req.query.bypass_cache === 'true';

  try {
    const data = await getData(key, bypassCache);
    res.json({
      key,
      data,
      source: bypassCache ? 'oracle_bypass' : 'orchestrator'
    });
  } catch (err) {
    console.error(`Error in GET /data/${key}:`, err);
    res.status(500).json({ error: 'Internal Server Error', message: err.message });
  }
});

// Metrics Endpoint
app.get('/metrics', (req, res) => {
  res.json({
    l1_hits: metrics.l1_hits,
    l2_hits: metrics.l2_hits,
    cache_misses: metrics.cache_misses,
    stampedes_prevented: metrics.stampedes_prevented,
    l1_evictions: metrics.l1_evictions
  });
});

// Extended endpoint for dashboard visualization
app.get('/dashboard-state', (req, res) => {
  res.json({
    metrics: {
      l1_hits: metrics.l1_hits,
      l2_hits: metrics.l2_hits,
      cache_misses: metrics.cache_misses,
      stampedes_prevented: metrics.stampedes_prevented,
      l1_evictions: metrics.l1_evictions
    },
    l1_queue: l1Cache.getQueue(),
    l1_capacity: l1Cache.capacity,
    redis_connected: isRedisConnected()
  });
});

// Reset metrics endpoint
app.post('/metrics/reset', (req, res) => {
  resetMetrics();
  res.json({ message: 'Metrics reset successfully', metrics });
});

// Start Server & Init Redis
async function startServer() {
  await initRedis();
  
  app.listen(config.port, () => {
    console.log(`=================================================`);
    console.log(`Caching Service Server running on port ${config.port}`);
    console.log(`Interactive dashboard at http://localhost:${config.port}`);
    console.log(`=================================================`);
  });
}

startServer();
