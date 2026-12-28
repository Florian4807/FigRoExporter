// Short-lived data only. The interface deliberately exposes no listing API.
export function memoryStore(now = Date.now, maxBytes = 64 * 1024 * 1024) {
  const entries = new Map();
  let size = 0;
  function remove(key) {
    const item = entries.get(key);
    if (item) size -= item.size;
    entries.delete(key);
  }
  function expire() {
    const time = now();
    for (const [key, item] of entries) if (item.expires <= time) remove(key);
  }
  const timer = setInterval(expire, 15000);
  timer.unref();
  function get(key) {
    const entry = entries.get(key);
    if (!entry) return null;
    if (entry.expires <= now()) {
      remove(key);
      return null;
    }
    return entry.value;
  }
  function set(key, value, ttl, unique = false) {
    expire();
    if (unique && entries.has(key)) return false;
    const bytes = Buffer.byteLength(JSON.stringify(value)) + key.length;
    if (entries.size >= 10000 || bytes + size - (entries.get(key)?.size || 0) > maxBytes)
      throw new Error('Store full');
    remove(key);
    entries.set(key, { value, size: bytes, expires: now() + ttl * 1000 });
    size += bytes;
    return true;
  }
  return {
    get,
    set,
    remove,
    close() {
      clearInterval(timer);
      entries.clear();
      size = 0;
    },
    take(key) {
      const result = get(key);
      remove(key);
      return result;
    },
    count(key, ttl) {
      const count = (get(key) || 0) + 1;
      const expires = entries.get(key)?.expires;
      set(key, count, ttl);
      if (expires) entries.get(key).expires = expires;
      return count;
    },
  };
}

export function redisStore(env, request = fetch) {
  let origin;
  try {
    origin = new URL(env.UPSTASH_REDIS_REST_URL);
  } catch {
    throw new Error('Missing shared store configuration');
  }
  if (origin.protocol !== 'https:' || origin.href !== origin.origin + '/' || !env.UPSTASH_REDIS_REST_TOKEN)
    throw new Error('Missing shared store configuration');
  async function run(...args) {
    const response = await request(origin, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
      headers: {
        Authorization: 'Bearer ' + env.UPSTASH_REDIS_REST_TOKEN,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(args),
    });
    if (!response.ok) throw new Error('Store unavailable');
    const data = await response.json();
    if (data.error || !('result' in data)) throw new Error('Store error');
    return data.result;
  }
  return {
    async get(key) {
      return JSON.parse(await run('GET', key));
    },
    async take(key) {
      return JSON.parse(await run('GETDEL', key));
    },
    async set(key, value, ttl, unique = false) {
      const result = await run('SET', key, JSON.stringify(value), 'EX', ttl, ...(unique ? ['NX'] : []));
      if (!unique && result !== 'OK') throw new Error('Store write failed');
      return result === 'OK';
    },
    remove(key) {
      return run('DEL', key);
    },
    async count(key, ttl) {
      const n = await run('INCR', key);
      if (n === 1) await run('EXPIRE', key, ttl);
      return n;
    },
  };
}
