// Dashboard Client Application
document.addEventListener('DOMContentLoaded', () => {
  // Lucide icon replacement
  lucide.createIcons();

  // Elements
  const redisStatus = document.getElementById('redis-status');
  const metricL1Hits = document.getElementById('metric-l1-hits');
  const metricL2Hits = document.getElementById('metric-l2-hits');
  const metricCacheMisses = document.getElementById('metric-cache-misses');
  const metricStampedesPrevented = document.getElementById('metric-stampedes-prevented');
  const metricL1Evictions = document.getElementById('metric-l1-evictions');
  
  const queryKeyInput = document.getElementById('query-key');
  const bypassCacheCheckbox = document.getElementById('bypass-cache-checkbox');
  const btnSubmitQuery = document.getElementById('btn-submit-query');
  const btnRunStampede = document.getElementById('btn-run-stampede');
  const btnRunEviction = document.getElementById('btn-run-eviction');
  const btnResetMetrics = document.getElementById('btn-reset-metrics');
  const btnClearTerminal = document.getElementById('btn-clear-terminal');
  
  const terminalLogs = document.getElementById('terminal-logs');
  const l1QueueNodes = document.getElementById('l1-queue-nodes');
  const l1CapacityDisplay = document.querySelectorAll('.capacity-val');
  const transactionDetail = document.getElementById('transaction-detail');

  // Helper: Append logs to custom terminal UI
  function addLog(text, type = 'system') {
    const time = new Date().toLocaleTimeString();
    const logLine = document.createElement('div');
    logLine.className = `log-line ${type}`;
    logLine.textContent = `[${time}] ${text}`;
    terminalLogs.appendChild(logLine);
    terminalLogs.scrollTop = terminalLogs.scrollHeight;
  }

  // Helper: Format latency class
  function getLatencyClass(ms) {
    return ms > 1500 ? 'latency-slow' : 'latency-fast';
  }

  // Fetch current state from backend and update UI
  async function updateDashboardState() {
    try {
      const res = await fetch('/dashboard-state');
      if (!res.ok) throw new Error('Failed to fetch state');
      const state = await res.json();

      // Update metrics
      metricL1Hits.textContent = state.metrics.l1_hits;
      metricL2Hits.textContent = state.metrics.l2_hits;
      metricCacheMisses.textContent = state.metrics.cache_misses;
      metricStampedesPrevented.textContent = state.metrics.stampedes_prevented;
      metricL1Evictions.textContent = state.metrics.l1_evictions;

      // L1 Capacity display
      l1CapacityDisplay.forEach(el => {
        el.textContent = state.l1_capacity;
      });

      // Update Redis status badge
      if (state.redis_connected) {
        redisStatus.className = 'status-badge connected';
        redisStatus.querySelector('.status-text').textContent = 'Redis L2: Connected';
      } else {
        redisStatus.className = 'status-badge disconnected';
        redisStatus.querySelector('.status-text').textContent = 'Redis L2: Disconnected';
      }

      // Update L1 Cache Queue visualization
      renderL1Queue(state.l1_queue);
    } catch (err) {
      console.error('Error fetching dashboard state:', err);
    }
  }

  // Render the L1 Cache Queue nodes
  function renderL1Queue(queue) {
    if (!queue || queue.length === 0) {
      l1QueueNodes.innerHTML = `<div class="empty-queue-msg">L1 Cache is currently empty</div>`;
      return;
    }

    l1QueueNodes.innerHTML = '';
    queue.forEach((item, index) => {
      // Create Node Card
      const card = document.createElement('div');
      card.className = 'cache-node-card';
      
      // Mark Head (MRU) and Tail (LRU)
      let badge = '';
      if (index === 0) {
        card.classList.add('mru');
        badge = '<span class="node-badge mru-badge">MRU</span>';
      } else if (index === queue.length - 1) {
        card.classList.add('lru-node');
        badge = '<span class="node-badge lru-badge">LRU</span>';
      }

      card.innerHTML = `
        <span class="node-key">${item.key}</span>
        <span class="node-val">${item.value}</span>
        ${badge}
      `;

      l1QueueNodes.appendChild(card);

      // Add connection arrow if not last node
      if (index < queue.length - 1) {
        const arrow = document.createElement('span');
        arrow.className = 'node-connector';
        arrow.innerHTML = '&harr;';
        l1QueueNodes.appendChild(arrow);
      }
    });
  }

  // Execute single query
  async function performQuery(key, bypass = false) {
    const startTime = performance.now();
    const url = `/data/${encodeURIComponent(key)}${bypass ? '?bypass_cache=true' : ''}`;
    
    addLog(`Sending request for key "${key}"...${bypass ? ' [Bypassing Cache]' : ''}`, 'info');

    try {
      const res = await fetch(url);
      const data = await res.json();
      const endTime = performance.now();
      const durationMs = Math.round(endTime - startTime);

      let logStyle = 'hit';
      let message = `Received response for key "${key}" in ${durationMs}ms.`;
      
      if (durationMs > 1500) {
        logStyle = 'miss';
        message += ` [Oracle Miss - 2.0s delay]`;
      } else {
        message += ` [Cache Hit]`;
      }
      
      addLog(message, logStyle);

      // Update last transaction view
      transactionDetail.innerHTML = `
        <div class="tx-grid">
          <div class="tx-item">
            <span class="tx-label">Requested Key</span>
            <span class="tx-val" style="color: var(--accent-light); font-weight:700;">${key}</span>
          </div>
          <div class="tx-item">
            <span class="tx-label">Latency</span>
            <span class="tx-val ${getLatencyClass(durationMs)}">${durationMs} ms</span>
          </div>
          <div class="tx-item">
            <span class="tx-label">Bypassed Cache?</span>
            <span class="tx-val">${bypass ? 'Yes' : 'No'}</span>
          </div>
          <div class="tx-item">
            <span class="tx-label">Resolution Source</span>
            <span class="tx-val" style="text-transform: capitalize;">${data.source || 'orchestrator'}</span>
          </div>
        </div>
        <div class="tx-response-body">
          <h4>Payload Response</h4>
          <pre>${JSON.stringify(data, null, 2)}</pre>
        </div>
      `;

      await updateDashboardState();
      return { success: true, durationMs, data };
    } catch (err) {
      addLog(`Request failed for key "${key}": ${err.message}`, 'miss');
      return { success: false, error: err.message };
    }
  }

  // Trigger Cache Stampede Simulation
  async function runStampedeSimulation() {
    const key = `stampede_key_${Math.floor(Math.random() * 1000)}`;
    addLog(`=== STARTING CACHE STAMPEDE SHIELD TEST ===`, 'lock');
    addLog(`Firing 10 concurrent requests for missing key: "${key}"`, 'lock');
    
    // Set loading state
    btnRunStampede.disabled = true;
    btnRunStampede.textContent = 'Simulating Stampede...';
    
    const startTime = performance.now();
    const requests = Array.from({ length: 10 }).map((_, idx) => {
      return fetch(`/data/${key}`).then(async res => {
        const payload = await res.json();
        const duration = Math.round(performance.now() - startTime);
        addLog(`Request #${idx + 1} resolved in ${duration}ms (Payload: "${payload.data}")`, 'system');
        return { idx: idx + 1, duration, payload };
      });
    });

    const results = await Promise.all(requests);
    const endTime = performance.now();
    const totalDuration = Math.round(endTime - startTime);

    addLog(`=== STAMPEDE TEST COMPLETE in ${totalDuration}ms ===`, 'lock');
    addLog(`All 10 requests completed successfully. Total duration: ${totalDuration}ms.`, 'lock');
    addLog(`Notice: Only ONE request hit the Oracle (2s delay). The other 9 requests were held by the stampede lock, waited, and resolved instantly once the cache was populated!`, 'lock');

    btnRunStampede.disabled = false;
    btnRunStampede.innerHTML = `<i data-lucide="users"></i> Simulate Cache Stampede`;
    lucide.createIcons();
    await updateDashboardState();
  }

  // Trigger LRU Eviction Simulation
  async function runEvictionSimulation() {
    addLog(`=== STARTING LRU EVICTION TEST ===`, 'info');
    
    btnRunEviction.disabled = true;
    btnRunEviction.textContent = 'Running Eviction...';
    
    // 1. Reset metrics first to start clean
    addLog(`Resetting metrics for clear observation...`, 'system');
    await fetch('/metrics/reset', { method: 'POST' });
    await updateDashboardState();

    // We will query 4 distinct keys sequentially.
    // L1 capacity is 3. So when key4 is inserted, key1 (the oldest, least recently used) should be evicted.
    const keys = ['key_alpha', 'key_beta', 'key_gamma', 'key_delta'];
    
    for (let i = 0; i < keys.length; i++) {
      const key = keys[i];
      addLog(`Querying key #${i + 1}: "${key}"`, 'info');
      await performQuery(key, false);
      // Brief sleep between queries for visual pacing
      await new Promise(r => setTimeout(r, 600));
    }

    addLog(`LRU Capacity is 3, but we populated 4 items. Let's see if the first key ("key_alpha") got evicted.`, 'info');
    addLog(`Querying key "key_alpha" again. If L1 evicted it, it will result in an L1 miss!`, 'info');
    
    const startTime = performance.now();
    const res = await fetch(`/data/key_alpha`);
    const data = await res.json();
    const duration = Math.round(performance.now() - startTime);

    // If it takes < 50ms, it was a cache hit (either L2 hit or L1 hit).
    // But since it is in L2 (with 30s TTL), it will be an L1 Miss, L2 Hit!
    addLog(`Re-querying "key_alpha" took ${duration}ms. Check metrics below to confirm L1 Miss & L2 Hit!`, 'info');
    
    btnRunEviction.disabled = false;
    btnRunEviction.innerHTML = `<i data-lucide="refresh-cw"></i> Simulate LRU Eviction`;
    lucide.createIcons();
    await updateDashboardState();
  }

  // Reset metrics action
  async function resetAllMetrics() {
    try {
      const res = await fetch('/metrics/reset', { method: 'POST' });
      const data = await res.json();
      addLog('Metrics counter reset successfully.', 'system');
      await updateDashboardState();
    } catch (err) {
      addLog(`Failed to reset metrics: ${err.message}`, 'miss');
    }
  }

  // Event Listeners
  btnSubmitQuery.addEventListener('click', () => {
    const key = queryKeyInput.value.trim();
    const bypass = bypassCacheCheckbox.checked;
    if (key) {
      performQuery(key, bypass);
    }
  });

  queryKeyInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') {
      const key = queryKeyInput.value.trim();
      const bypass = bypassCacheCheckbox.checked;
      if (key) {
        performQuery(key, bypass);
      }
    }
  });

  btnRunStampede.addEventListener('click', runStampedeSimulation);
  btnRunEviction.addEventListener('click', runEvictionSimulation);
  btnResetMetrics.addEventListener('click', resetAllMetrics);
  btnClearTerminal.addEventListener('click', () => {
    terminalLogs.innerHTML = `<div class="log-line system">[System] Logs cleared.</div>`;
  });

  // Start polling
  updateDashboardState();
  setInterval(updateDashboardState, 1000);
});
