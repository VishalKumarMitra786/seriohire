// The real Firebase web config lives in public/js/config.local.js, which is gitignored and never committed.
// Local/deploy: create config.local.js exporting FIREBASE_CONFIG (see config.local.example.js).
// Missing file means demo mode (localStorage), which is what CI and unit tests use.
export const FIREBASE_CONFIG = await import('./config.local.js').then((m) => m.FIREBASE_CONFIG || null).catch(() => null);
