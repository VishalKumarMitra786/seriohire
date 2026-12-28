// Loads firebase/functions/index.js with firebase-admin, firebase-functions and razorpay replaced by in-memory fakes
// (intercepts Module._load), so handlers run without the emulator or installed deps.
const Module = require('module');
const path = require('path');
const INDEX = path.resolve(__dirname, '../../firebase/functions/index.js');

class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }
const isInc = (v) => v && typeof v === 'object' && '__inc' in v;
// Like the real thing, set(..., { merge: true }) merges nested maps while update() replaces a field.
const isMap = (v) => v && Object.getPrototypeOf(v) === Object.prototype && !('__inc' in v) && !('__del' in v) && !('__vec' in v);
const merge = (cur, patch) => apply(cur, Object.fromEntries(Object.entries(patch).map(([k, v]) => [k, isMap(v) && isMap(cur[k]) ? merge(cur[k], v) : v])));
const apply = (cur, patch) => { const o = { ...cur }; for (const [k, v] of Object.entries(patch)) { if (v && v.__del) delete o[k]; else o[k] = isInc(v) ? (o[k] || 0) + v.__inc : v; } return o; };

function makeDb(data, state) {
  const snap = (p) => ({ id: p.split('/').pop(), exists: data.has(p), data: () => (data.has(p) ? data.get(p) : undefined), get ref() { return docRef(p); } });
  const docRef = (p) => ({ path: p, id: p.split('/').pop(), get: async () => snap(p), set: async (v, o) => { data.set(p, o?.merge ? merge(data.get(p) || {}, v) : v); }, update: async (v) => { data.set(p, apply(data.get(p) || {}, v)); }, delete: async () => { data.delete(p); } });
  const query = (col, filters = []) => {
    const rows = () => [...data.keys()].filter((k) => k.startsWith(col + '/') && !k.slice(col.length + 1).includes('/'))
      .filter((k) => filters.every(([f, op, v]) => (op === '==' ? data.get(k)[f] === v : op === '<' ? data.get(k)[f] < v : data.get(k)[f] > v))).map(snap);
    const q = {
      where: (f, op, v) => query(col, [...filters, [f, op, v]]), orderBy: () => q, limit: () => q, startAfter: () => q, select: () => q,
      get: async () => { const docs = rows(); return { docs, size: docs.length, forEach: (f) => docs.forEach(f) }; }, count: () => ({ get: async () => ({ data: () => ({ count: rows().length }) }) }),
      findNearest: () => ({ get: async () => { if (state.nearestError) throw state.nearestError; return { docs: rows() }; } }),
    };
    return q;
  };
  return {
    doc: docRef, collection: (c) => ({ ...query(c), doc: (id = `auto${++state.seq}`) => docRef(`${c}/${id}`) }),
    // Like the real Admin SDK, a transaction refuses a read after a write.
    runTransaction: async (fn) => { let wrote = false; return fn({
      get: async (r) => { if (wrote) throw new Error('Firestore transactions require all reads to be executed before all writes.'); return r.get(); },
      set: (r, v, o) => { wrote = true; data.set(r.path, o?.merge ? merge(data.get(r.path) || {}, v) : v); },
      update: (r, v) => { wrote = true; data.set(r.path, apply(data.get(r.path) || {}, v)); },
      delete: (r) => { wrote = true; data.delete(r.path); } }); },
  };
}

// state: { data: Map(path -> doc), secrets, razorpayOrders: [] }. Returns { fns, state, search, restore }.
// The code defaults PAYMENT_PROVIDER to none (as the env files do); tests that predate gateways run as staging does today: Razorpay, sandbox.
const TEST_DEFAULTS = { PAYMENT_PROVIDER: 'razorpay', PAYMENT_ENV: 'sandbox' };
function loadFunctions() {
  const state = { data: new Map(), seq: 0, secrets: Object.fromEntries(['RAZORPAY_WEBHOOK_SECRET', 'RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET', 'CASHFREE_CLIENT_ID', 'CASHFREE_CLIENT_SECRET', 'GEMINI_API_KEY'].map((n) => [n, ['fake', n.toLowerCase()].join('-')])), razorpayCalls: [] };
  const db = makeDb(state.data, state);
  const firestore = () => db; firestore.Timestamp = { fromMillis: (m) => ({ toMillis: () => m }) }; firestore.FieldValue = { increment: (n) => ({ __inc: n }), vector: (v) => ({ __vec: v }), delete: () => ({ __del: true }) };
  state.deletedFiles = [];
  const bucket = () => ({ file: (path) => ({ delete: async () => { if (state.deleteError) throw state.deleteError; state.deletedFiles.push(path); }, getSignedUrl: async () => [`https://files.invalid/${path}`] }), getFiles: async () => [[]] });
  const fakes = {
    'firebase-admin': { initializeApp() {}, auth: () => state.auth || {}, firestore, storage: () => ({ bucket }) },
    'firebase-functions/v2/https': { HttpsError, onCall: (o, f) => f || o, onRequest: (o, f) => f || o },
    'firebase-functions/v2': { setGlobalOptions() {} },
    'firebase-functions/v2/scheduler': { onSchedule: (o, f) => f },
    'firebase-functions/v2/firestore': { onDocumentUpdated: (o, f) => f, onDocumentWritten: (o, f) => f, onDocumentCreated: (o, f) => f },
    'firebase-functions/v2/pubsub': { onMessagePublished: (o, f) => f },
    'firebase-functions/params': { defineSecret: (name) => ({ value: () => state.secrets[name] }), defineString: (n, o) => ({ value: () => (state.params && state.params[n]) ?? (TEST_DEFAULTS[n] ?? o.default) }), defineBoolean: (n, o) => ({ value: () => (state.params && state.params[n]) ?? o.default }), defineInt: (n, o) => ({ value: () => (state.params && state.params[n]) ?? o.default }) },
    razorpay: class { constructor() { this.orders = { create: async (o) => { state.razorpayCalls.push(o); return { id: 'order_test1', amount: o.amount }; } }; } },
  };
  const orig = Module._load;
  Module._load = function (req, ...rest) { return req in fakes ? fakes[req] : orig.call(this, req, ...rest); };
  delete require.cache[INDEX];
  const search = require(path.resolve(__dirname, '../../firebase/functions/search.js'));
  const realEmbed = search.geminiEmbed;
  const fns = require(INDEX);
  return { fns, state, search, restore() { Module._load = orig; search.geminiEmbed = realEmbed; delete require.cache[INDEX]; } };
}
module.exports = { loadFunctions };
