// Currency helpers: detect the visitor's region, show amounts in that region's currency (India = INR).
// RATES are approximate units per 1 USD, for display only. Replace with a daily-refreshed rates.json before launch.
export const RATES = { USD: 1, INR: 88, EUR: 0.86, GBP: 0.75, AED: 3.67, SGD: 1.3, CAD: 1.38, AUD: 1.52, NZD: 1.7, JPY: 150, CNY: 7.1, HKD: 7.8,
  KRW: 1400, CHF: 0.8, SEK: 9.5, NOK: 10.2, DKK: 6.4, PLN: 3.7, CZK: 22, TRY: 40, ILS: 3.6, SAR: 3.75, QAR: 3.64, KWD: 0.31, ZAR: 18, NGN: 1500,
  KES: 129, EGP: 49, BRL: 5.4, MXN: 18.5, THB: 33, MYR: 4.2, IDR: 16000, PHP: 57, VND: 25000, PKR: 280, BDT: 122, LKR: 300, NPR: 140 };
import { INTERNATIONAL_PAYMENTS } from './config.js';
// R24: one switch. `flags` is mutable only so unit tests can run the R5 behaviour under true; production code never writes it.
export const MULTI_CURRENCY = INTERNATIONAL_PAYMENTS;
export const flags = { multi: INTERNATIONAL_PAYMENTS };
export const multiCurrency = () => flags.multi;
export const ALL_CURRENCIES = Object.keys(RATES);

const EUR = ['DE', 'FR', 'IT', 'ES', 'NL', 'BE', 'AT', 'IE', 'PT', 'FI', 'GR', 'LU', 'SK', 'SI', 'EE', 'LV', 'LT', 'MT', 'CY', 'HR'];
const COUNTRY = { IN: 'INR', US: 'USD', GB: 'GBP', AE: 'AED', SG: 'SGD', CA: 'CAD', AU: 'AUD', NZ: 'NZD', JP: 'JPY', CN: 'CNY', HK: 'HKD', KR: 'KRW',
  CH: 'CHF', SE: 'SEK', NO: 'NOK', DK: 'DKK', PL: 'PLN', CZ: 'CZK', TR: 'TRY', IL: 'ILS', SA: 'SAR', QA: 'QAR', KW: 'KWD', ZA: 'ZAR', NG: 'NGN',
  KE: 'KES', EG: 'EGP', BR: 'BRL', MX: 'MXN', TH: 'THB', MY: 'MYR', ID: 'IDR', PH: 'PHP', VN: 'VND', PK: 'PKR', BD: 'BDT', LK: 'LKR', NP: 'NPR' };
EUR.forEach(c => (COUNTRY[c] = 'EUR'));

export function detectRegion() {
  for (const l of navigator.languages || [navigator.language]) {
    try { const r = new Intl.Locale(l).region; if (r) return r; } catch {} // only explicit regions like en-IN, not bare "en"
  }
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
  return /Kolkata|Calcutta/.test(tz) ? 'IN' : 'US';
}
export const detectedCurrency = () => COUNTRY[detectRegion()] || 'USD';
export const viewerCurrency = () => { if (!flags.multi) return 'INR'; try { const c = localStorage.getItem('jb_cur'); if (c && RATES[c]) return c; } catch {} return detectedCurrency(); };
export const setViewerCurrency = (c) => { if (!flags.multi) return; try { localStorage.setItem('jb_cur', c); } catch {} };

export const convert = (amount, from, to) => (from === to || !RATES[from] || !RATES[to]) ? amount : (amount / RATES[from]) * RATES[to];
// Round converted amounts to a readable figure (3 significant digits) so "≈" values do not look falsely precise.
const tidy = (n) => { if (n === 0) return 0; const p = 10 ** (Math.floor(Math.log10(Math.abs(n))) - 2); return Math.round(n / p) * p; };
export function money(amount, cur, { approx = false } = {}) {
  const v = approx ? tidy(amount) : amount;
  const zero = ['JPY', 'KRW', 'VND', 'IDR'].includes(cur);
  return new Intl.NumberFormat(flags.multi ? (navigator.language || 'en') : 'en-IN', { style: 'currency', currency: cur, maximumFractionDigits: zero || v >= 100 || Number.isInteger(v) ? 0 : 2 }).format(v);
}
