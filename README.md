# CacheFlow: High-Performance Multi-Layer Caching Service

A robust, high-performance, two-layer caching service built using **Node.js (Express)** and **Redis** to shield a simulated slow database ("Oracle"). It features a custom Least Recently Used (LRU) L1 cache built from scratch, a distributed L2 cache, cache stampede protection via Redis-based locking, and a premium real-time metrics dashboard.

---

## 1. System Architecture

The service leverages a multi-layered design to optimize data access latency and minimize oracle database load:

```
                  [ HTTP Client Request ]
                             │
                             ▼
                    ┌─────────────────┐
                    │    L1 Cache     │  ◄── In-Memory LRU (O(1) Hash Map + Doubly Linked List)
                    │  (Nanosecond)   │
                    └────────┬────────┘
                             │ (Miss)
                             ▼
                    ┌─────────────────┐
                    │    L2 Cache     │  ◄── Redis Shared Cache (30s TTL, Millisecond)
                    │  (Millisecond)  │
                    └────────┬────────┘
                             │ (Miss)
                             ▼
                    ┌─────────────────┐
                    │ Distributed Lock│  ◄── Redis SET NX PX Lock Manager (5s TTL)
                    │  (Stampede Guard)│
                    └────────┬────────┘
                             │ (Acquired)
                             ▼
                    ┌─────────────────┐
                    │ Simulated Oracle│  ◄── Slow DB Simulation (2.0s artificial delay)
                    │    (Slow DB)    │
                    └─────────────────┘
```

### Key Core Features
1. **L1 Cache (In-Memory LRU)**: Resides in the application memory. Custom-built from scratch using a `HashMap` and a `Doubly Linked List` to achieve strict $O(1)$ search, insert, and eviction operations.
2. **L2 Cache (Shared Redis)**: A shared network cache with a 30-second Time-To-Live (TTL) configuration.
3. **Cache Stampede Guard**: When multiple concurrent requests miss the L2 cache for the same key, a Redis distributed lock (`SET NX PX 5000`) guarantees that **only one request** queries the Oracle. Other requests wait and retry, resolving their values from the cache once populated.
4. **Cache Promotion**: When data is resolved from the L2 cache (L1 miss, L2 hit), it is automatically promoted to the L1 cache to speed up subsequent queries.
5. **Interactive Dashboard**: A beautiful visual dashboard serving on `http://localhost:8080/` to visualize L1 cache nodes, live metrics, and run interactive stampede and eviction simulations.

---

## 2. Directory Structure

```
.
├── src/
│   ├── api/
│   │   ├── server.js          # Express server with /data/:key and /metrics endpoints
│   │   └── public/            # Visual dashboard frontend files
│   │       ├── index.html     # Dashboard layout
│   │       ├── styles.css     # Premium dark mode CSS
│   │       └── app.js         # Frontend logic and simulations
│   ├── cache/
│   │   ├── lru.js             # Custom L1 LRU Cache implementation
│   │   └── redis.js           # L2 Redis interface & distributed locking
│   ├── services/
│   │   ├── oracle.js          # Simulated slow Database Source (2s latency)
│   │   └── orchestrator.js    # Caching sequence logic
│   └── config/
│       ├── config.js          # Application configuration
│       └── metrics.js         # Performance metrics counters
├── tests/
│   └── stampede.test.js       # Integration test for cache stampedes
├── Dockerfile                 # Application Docker config
├── docker-compose.yml         # Container orchestration config
├── .env.example               # Template environment variables
├── .env                       # Local environment variables
└── README.md                  # Project documentation
```

---

## 3. Installation & Getting Started

### Prerequisites
- [Docker](https://www.docker.com/) & [Docker Compose](https://docs.docker.com/compose/)
- Alternatively, local installation requires Node.js (v20+) and a running Redis instance.

### Running with Docker Compose (Recommended)

1. Clone or copy the repository files.
2. Build and spin up the containers:
   ```bash
   docker-compose up --build
   ```
3. Once running, open your web browser and navigate to:
   - **Dashboard**: [http://localhost:8080](http://localhost:8080)
   - **Metrics Endpoint**: [http://localhost:8080/metrics](http://localhost:8080/metrics)

---

## 4. Local Development Setup

If you prefer to run the service outside of Docker:

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy the `.env.example` file to `.env`:
   ```bash
   cp .env.example .env
   ```
3. Ensure Redis is running locally on port `6379`.
4. Start the development server:
   ```bash
   npm start
   ```

---

## 5. API Reference & Usage

### 1. Retrieve Data
Fetches the value for a specific key.
- **Method**: `GET`
- **Path**: `/data/:key`
- **Optional Query Params**: `bypass_cache=true` (forces a direct Oracle read and updates L1/L2 caches)

**Example Call**:
```bash
curl -i "http://localhost:8080/data/user_101"
```

**Response (Cache Miss / First fetch)**:
*(Takes exactly 2.0 seconds)*
```json
{
  "key": "user_101",
  "data": "Simulated_Data_Payload_For_user_101",
  "source": "orchestrator"
}
```

**Response (Cache Hit)**:
*(Instantaneous)*
```json
{
  "key": "user_101",
  "data": "Simulated_Data_Payload_For_user_101",
  "source": "orchestrator"
}
```

**Bypass Cache Example**:
*(Forces Oracle read, takes 2 seconds)*
```bash
curl -i "http://localhost:8080/data/user_101?bypass_cache=true"
```

---

### 2. Retrieve Caching Metrics
Returns performance statistics of the caching service.
- **Method**: `GET`
- **Path**: `/metrics`

**Example Call**:
```bash
curl -s "http://localhost:8080/metrics"
```

**Expected Response**:
```json
{
  "l1_hits": 12,
  "l2_hits": 4,
  "cache_misses": 2,
  "stampedes_prevented": 9,
  "l1_evictions": 1
}
```

---

### 3. Reset Metrics
Resets all caching performance counters.
- **Method**: `POST`
- **Path**: `/metrics/reset`

**Example Call**:
```bash
curl -X POST "http://localhost:8080/metrics/reset"
```

---

## 6. Testing Cache Stampede & Eviction

### Automated Integration Test
We have provided an automated integration test script that performs a concurrency stampede test:
1. Resets server metrics.
2. Fires 10 concurrent requests to `/data/stampede_test_key` at the exact same millisecond.
3. Asserts that the Oracle database is queried only **once**.
4. Asserts that 9 cache stampedes are prevented.

To execute the test:
```bash
npm run test:stampede
```

---

## 7. Deep-Dive Explanations

### Custom LRU Eviction Policy
Our custom L1 cache uses a `HashMap` paired with a `Doubly Linked List`.
- **HashMap** contains keys mapped directly to DLL nodes, enabling $O(1)$ lookups.
- **Doubly Linked List** keeps track of chronological access order.
  - When an element is read (`get`) or updated (`put`), it is detached and re-linked at the **head** (MRU - Most Recently Used position).
  - When the cache capacity is exceeded, the node immediately before the **tail** (LRU - Least Recently Used position) is removed from the DLL, and its corresponding key is deleted from the HashMap, freeing memory in constant time $O(1)$.

### Thundering Herd / Cache Stampede Prevention
Without concurrency controls, when a high-traffic key expires in the cache, hundreds of queries simultaneously miss the cache and overwhelm the database. 
- In this application, if an L2 cache miss occurs, the worker attempts to acquire an exclusive lock: `SET lock:{key} true NX PX 5000`.
- The `NX` option ensures only **one** instance gets the lock.
- The `PX 5000` option assigns a 5-second TTL to the lock. If the instance holding the lock crashes or stalls, the lock is automatically released by Redis after 5 seconds to avoid deadlocks.
- The thread/coroutine that failed to acquire the lock enters a poll-and-retry loop, checking the cache every 100 milliseconds. Once the lock owner writes the fresh value back to the caches, all waiting threads read it directly, incrementing `stampedes_prevented`.
