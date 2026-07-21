# CacheFlow — Keep Your Database Happy

Ever had a database that just couldn't handle the traffic? Yeah, me too.

CacheFlow is a two-layer caching service built with **Node.js (Express)** and **Redis** that sits in front of a slow database (we call ours "Oracle") and takes the heat off it. It comes with a custom-built LRU cache (because buying one felt like cheating), distributed caching, stampede protection so your DB doesn't get trampled, and a dashboard that actually looks good.

---

## How It All Fits Together

When you ask for data, here's the journey it takes:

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

### What Makes This Thing Tick

1. **L1 Cache (In-Memory LRU)** — Lives right inside your app's memory. Built from scratch with a `HashMap` + `Doubly Linked List` so every operation is a clean $O(1)$. No shortcuts.
2. **L2 Cache (Shared Redis)** — A network-level cache with a 30-second TTL. Because sometimes one layer isn't enough.
3. **Cache Stampede Guard** — When a thousand requests all miss the cache at once (classic), a Redis distributed lock (`SET NX PX 5000`) makes sure only **one**倒霉蛋 goes to the database. Everyone else waits patiently.
4. **Cache Promotion** — Data found in L2 gets automatically bumped up to L1. Speed matters.
5. **Interactive Dashboard** — A real dashboard at `http://localhost:8080/` where you can watch cache nodes dance, see live metrics, and run stampede simulations without breaking a sweat.

---

## Project Layout

```
.
├── src/
│   ├── api/
│   │   ├── server.js          # The Express server — /data/:key and /metrics live here
│   │   └── public/            # Dashboard frontend (yes, it's pretty)
│   │       ├── index.html     # The dashboard itself
│   │       ├── styles.css     # Dark mode done right
│   │       └── app.js         # Frontend logic + simulation wizardry
│   ├── cache/
│   │   ├── lru.js             # Custom L1 LRU — hand-rolled, no frameworks
│   │   └── redis.js           # L2 Redis layer + distributed lock magic
│   ├── services/
│   │   ├── oracle.js          # That slow database we keep talking about
│   │   └── orchestrator.js    # The brains — coordinates the whole caching dance
│   └── config/
│       ├── config.js          # Where all the knobs and dials live
│       └── metrics.js         # Counting hits, misses, and everything in between
├── tests/
│   └── stampede.test.js       # Making sure stampedes don't actually happen
├── Dockerfile                 # Because containers are life
├── docker-compose.yml         # One command to rule them all
├── .env.example               # Copy this, fill it in, you're good
├── .env                       # Your local secrets
└── README.md                  # You're reading it
```

---

## Getting Started

### You'll Need
- [Docker](https://www.docker.com/) & [Docker Compose](https://docs.docker.com/compose/), or
- Node.js (v20+) and a Redis server if you're going the old-school route

### The Easy Way (Docker Compose)

```bash
docker-compose up --build
```

Then open:

- **Dashboard** → [http://localhost:8080](http://localhost:8080)
- **Metrics** → [http://localhost:8080/metrics](http://localhost:8080/metrics)

### The DIY Way (Local Setup)

```bash
npm install
cp .env.example .env
# Make sure Redis is running on port 6379
npm start
```

---

## API — What You Can Do

### Get Data

```bash
curl -i "http://localhost:8080/data/user_101"
```

First time? It'll take 2 seconds (that slow DB, remember?). After that? Instant.

Want to skip the cache and hit the database directly?

```bash
curl -i "http://localhost:8080/data/user_101?bypass_cache=true"
```

### Check Metrics

```bash
curl -s "http://localhost:8080/metrics"
```

You'll get something like:
```json
{
  "l1_hits": 12,
  "l2_hits": 4,
  "cache_misses": 2,
  "stampedes_prevented": 9,
  "l1_evictions": 1
}
```

### Reset Everything

```bash
curl -X POST "http://localhost:8080/metrics/reset"
```

---

## Testing the Stampede

Want to see the stampede guard in action? Fire 10 requests at once:

```bash
npm run test:stampede
```

The test:
1. Resets metrics
2. Launches 10 concurrent requests to the same key
3. Makes sure the database got hit exactly **once**
4. Confirms 9 stampedes were prevented

---

## How It Works Under the Hood

### The Custom LRU Cache

It's a `HashMap` + `Doubly Linked List` situation:
- The `HashMap` maps keys to linked list nodes. Finding stuff is $O(1)$.
- The `Doubly Linked List` keeps things in access order.
  - Use something? It goes to the **front** (it's the Most Recently Used).
  - Cache full? The **last** item (Least Recently Used) gets evicted. Also $O(1)$.

### Stopping the Thundering Herd

Imagine this: a popular key expires. Suddenly *everyone* misses the cache and hits the database at the same time. Chaos.

Here's how we stop it:
- On an L2 miss, the request tries to grab a Redis lock: `SET lock:{key} true NX PX 5000`
- `NX` means only one request gets the lock. Everyone else is told "wait your turn."
- The lock auto-expires in 5 seconds (with `PX 5000`), so if something crashes, no deadlock.
- The waiters poll the cache every 100ms. As soon as the lock holder writes the data, everyone reads it directly. Clean.
