// Minimal in-memory Admin Firestore for unit tests (doc get/set/update/delete, where/limit queries, transactions, Timestamp).
export function fakeFirestore() {
  const data = new Map();
  const put = (p, v, o) => data.set(p, o && o.merge ? { ...(data.get(p) || {}), ...v } : { ...v });
  const snap = (p) => { const d = data.has(p) ? { ...data.get(p) } : undefined; return { id: p.split('/').pop(), exists: d !== undefined, data: () => d, get ref() { return ref(p); } }; }; // immutable, like the real thing
  const ref = (p) => ({ path: p, get: async () => snap(p), set: async (v, o) => put(p, v, o), update: async (v) => { if (!data.has(p)) throw new Error('no doc'); put(p, v, { merge: true }); }, delete: async () => { data.delete(p); } });
  const query = (col, f = [], max = 1e9) => ({
    where: (k, op, v) => query(col, [...f, [k, v]], max), limit: (n) => query(col, f, n),
    get: async () => ({ docs: [...data.keys()].filter((k) => k.startsWith(col + '/') && f.every(([a, v]) => data.get(k)[a] === v)).slice(0, max).map(snap) }),
  });
  const db = {
    data, doc: ref, collection: (c) => query(c),
    runTransaction: async (fn) => fn({ get: async (r) => r.get(), set: (r, v, o) => put(r.path, v, o), delete: (r) => data.delete(r.path) }),
  };
  return db;
}
export const Timestamp = { fromMillis: (m) => ({ toMillis: () => m }) };
