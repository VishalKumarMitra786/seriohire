// Edit this file to change prices. 1 credit = 1 paid action (a job post or an application).
// India: single credits at ₹10. Elsewhere tiny card payments are not viable (fixed gateway fees), so credits are sold in packs.
import { convert, money } from './currency.js';
export { money };
const INR_PACKS = [{ credits: 1, price: 10 }, { credits: 5, price: 45 }, { credits: 20, price: 160 }];
const USD_PACKS = [{ credits: 10, price: 3 }, { credits: 30, price: 8 }];
// Pack prices in any other currency are the USD price converted and rounded to a clean number.
const clean = (n) => (n >= 100 ? Math.round(n / 5) * 5 : n >= 10 ? Math.round(n) : Math.round(n * 2) / 2);
export const packsFor = (cur) => cur === 'INR' ? INR_PACKS : cur === 'USD' ? USD_PACKS : USD_PACKS.map(p => ({ credits: p.credits, price: clean(convert(p.price, 'USD', cur)) }));
