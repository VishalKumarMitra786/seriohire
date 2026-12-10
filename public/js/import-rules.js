// R26: the address rules, mirrored from firebase/functions/imports.js (parity test) for the form and the demo store.
// The server decides; this only helps the owner catch a mistake before publishing.
// --- address rules (keep identical in public/js/import-rules.js) ---
const ADDRESS = /^[a-z0-9._%+-]{1,64}@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/;
// One ASCII address, an allow pattern with exactly one "@" (N6). ASCII is checked before lower-casing, so look-alike letters never fold in.
function cleanAddress(v) {
  if (typeof v !== 'string') return null;
  const t = v.trim();
  if (t.length > 254 || !/^[\x21-\x7e]+$/.test(t)) return null;
  const s = t.toLowerCase();
  if (!ADDRESS.test(s)) return null;
  const local = s.split('@')[0];
  if (local.startsWith('.') || local.endsWith('.') || local.includes('..') || !claimEmail(s).split('@')[0] || !limitEmail(s).split('@')[0]) return null;
  return s;
}
// The canonical form for claim: strict, so a +tag is kept outside Gmail (a different address can be a different person).
function claimEmail(address) {
  let [local, domain] = String(address).trim().toLowerCase().split('@');
  if (domain === 'googlemail.com') domain = 'gmail.com';
  if (domain === 'gmail.com') local = local.split('+')[0].replace(/\./g, '');
  return `${local}@${domain}`;
}
// The wider form for suppression and email limits: +tag is dropped on every domain, so a stop request or a limit cannot be dodged with a tag.
function limitEmail(address) {
  let [local, domain] = String(address).trim().toLowerCase().split('@');
  if (domain === 'googlemail.com') domain = 'gmail.com';
  local = local.split('+')[0];
  if (domain === 'gmail.com') local = local.replace(/\./g, '');
  return `${local}@${domain}`;
}
const TYPOS = { 'gmial.com': 'gmail.com', 'gmai.com': 'gmail.com', 'gmal.com': 'gmail.com', 'gamil.com': 'gmail.com', 'gnail.com': 'gmail.com', 'gmail.co': 'gmail.com', 'gmail.con': 'gmail.com', 'gmail.cm': 'gmail.com',
  'hotmial.com': 'hotmail.com', 'hotmai.com': 'hotmail.com', 'hotmail.con': 'hotmail.com', 'outlok.com': 'outlook.com', 'outloo.com': 'outlook.com', 'outlook.con': 'outlook.com',
  'yaho.com': 'yahoo.com', 'yahooo.com': 'yahoo.com', 'yahoo.con': 'yahoo.com', 'rediffmai.com': 'rediffmail.com', 'icloud.con': 'icloud.com' };
function suggestAddress(address) {
  const [local, domain] = String(address).split('@');
  return Object.prototype.hasOwnProperty.call(TYPOS, domain) ? `${local}@${TYPOS[domain]}` : '';
}
// --- end address rules ---
export { cleanAddress, claimEmail, limitEmail, suggestAddress };
export const addedLabel = (name) => `Added by SerioHire for ${name}, with their permission`;
export const HOW = [['email', 'Email'], ['message', 'Message'], ['phone', 'Phone call'], ['in-person', 'In person']];
