// Storage abstraction. Production = Forge Storage (@forge/kvs); tests = in-memory.
// Keys follow Forge KVS rules ([a-zA-Z0-9:._\s-#], <=500 chars): "node:KEY", "edge:FROM.TO.TYPE", "own:KEY".

export function createMemoryStore() {
  const m = new Map();
  return {
    async get(k) { return m.has(k) ? structuredClone(m.get(k)) : undefined; },
    async set(k, v) { m.set(k, structuredClone(v)); },
    async delete(k) { m.delete(k); },
    async list(prefix) {
      return [...m.entries()].filter(([k]) => k.startsWith(prefix)).sort(([a], [b]) => (a < b ? -1 : 1)).map(([key, value]) => ({ key, value: structuredClone(value) }));
    },
    _size: () => m.size,
  };
}

export async function createKvsStore() {
  const { kvs, WhereConditions } = await import('@forge/kvs');
  return {
    get: (k) => kvs.get(k),
    set: (k, v) => kvs.set(k, v),
    delete: (k) => kvs.delete(k),
    async list(prefix) {
      const out = [];
      let cursor;
      do {
        let q = kvs.query().where('key', WhereConditions.beginsWith(prefix)).limit(100);
        if (cursor) q = q.cursor(cursor);
        const page = await q.getMany();
        out.push(...page.results);
        cursor = page.nextCursor;
      } while (cursor);
      return out;
    },
  };
}

export const edgeKey = (e) => `edge:${e.from}.${e.to}.${e.type}`;

export async function loadGraphData(store) {
  const nodes = (await store.list('node:')).map((r) => r.value);
  const edges = (await store.list('edge:')).map((r) => r.value);
  return { nodes, edges };
}
