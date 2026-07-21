import { metrics } from '../config/metrics.js';

class Node {
  constructor(key, value) {
    this.key = key;
    this.value = value;
    this.prev = null;
    this.next = null;
  }
}

export class LRUCache {
  constructor(capacity = 100) {
    this.capacity = capacity;
    this.cacheMap = new Map(); // Hash Map for O(1) lookup
    
    // Dummy head and tail to simplify edge cases
    this.head = new Node(null, null);
    this.tail = new Node(null, null);
    this.head.next = this.tail;
    this.tail.prev = this.head;
  }

  // Get current size of cache
  get size() {
    return this.cacheMap.size;
  }

  // Retrieves value and updates recency
  get(key) {
    if (!this.cacheMap.has(key)) {
      return null;
    }
    const node = this.cacheMap.get(key);
    this._removeNode(node);
    this._addNodeToHead(node);
    return node.value;
  }

  // Inserts or updates value, and evicts if capacity is exceeded
  put(key, value) {
    if (this.cacheMap.has(key)) {
      const node = this.cacheMap.get(key);
      node.value = value;
      this._removeNode(node);
      this._addNodeToHead(node);
    } else {
      const newNode = new Node(key, value);
      this.cacheMap.set(key, newNode);
      this._addNodeToHead(newNode);

      if (this.cacheMap.size > this.capacity) {
        this._evictTail();
      }
    }
  }

  // Helper method: removes a node from the linked list
  _removeNode(node) {
    const prevNode = node.prev;
    const nextNode = node.next;
    if (prevNode) prevNode.next = nextNode;
    if (nextNode) nextNode.prev = prevNode;
  }

  // Helper method: adds a node right after the head
  _addNodeToHead(node) {
    const originalHeadNext = this.head.next;
    this.head.next = node;
    node.prev = this.head;
    node.next = originalHeadNext;
    originalHeadNext.prev = node;
  }

  // Helper method: evicts the node before the tail
  _evictTail() {
    const tailNode = this.tail.prev;
    if (tailNode === this.head) {
      return;
    }
    this._removeNode(tailNode);
    this.cacheMap.delete(tailNode.key);
    metrics.l1_evictions++;
  }

  // Helper method for visualization: returns array of elements in order of recency
  getQueue() {
    const queue = [];
    let current = this.head.next;
    while (current !== this.tail) {
      queue.push({ key: current.key, value: current.value });
      current = current.next;
    }
    return queue;
  }
}
