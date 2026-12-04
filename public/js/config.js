// The real Firebase web config lives in public/js/config.local.js, which is gitignored and never committed.
// Local/deploy: create config.local.js exporting FIREBASE_CONFIG (see config.local.example.js).
// Missing file means demo mode (localStorage), which is what CI and unit tests use.
export const FIREBASE_CONFIG = await import('./config.local.js').then((m) => m.FIREBASE_CONFIG || null).catch(() => null);

// R18 sign-in methods shown on /signin. Allowed: 'email' (link), 'google', 'phone'. Launch default: email link only.
// Google and phone code stay in the app; to bring them back edit this list, e.g. ['email', 'google', 'phone'], after the
// Firebase console prerequisites in docs/sdlc/RUNBOOK.md. The phone reCAPTCHA is only created when a code is requested,
// so with phone off nothing from reCAPTCHA is loaded. Security rules and Firebase providers are enforced server-side, not here.
export const SIGNIN_METHODS = ['email'];
