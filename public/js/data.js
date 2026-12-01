// Chooses the data layer: demo (browser storage) until FIREBASE_CONFIG is set, then Firebase.
// Every method except session() is async, so the UI works the same with both.
import { store as demo, STATUSES, LIMITS, RULES } from './store.js';
import { FIREBASE_CONFIG } from './config.js';
export { STATUSES, LIMITS, RULES };
const asAsync = (o) => Object.fromEntries(Object.entries(o).filter(([, f]) => typeof f === 'function')
  .map(([k, f]) => [k, k === 'session' ? () => f.call(o) : async (...a) => f.apply(o, a)]));
export const store = FIREBASE_CONFIG
  ? (await import('./store-firebase.js')).createStore(FIREBASE_CONFIG)
  : { ...asAsync(demo), mode: 'demo', canTestPay: true, init: async () => {}, refresh: async () => {} };
