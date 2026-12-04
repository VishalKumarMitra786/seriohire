'use strict';
const crypto = require('crypto');
// One person should get the welcome gift once, however many accounts they make. These keys identify the PERSON, not the account.
// Email: lowercase, drop +tag, and for Gmail also drop dots. Phone: digits only. Hashed so no raw email or phone is stored.
function normEmail(email) {
  const e = String(email || '').trim().toLowerCase(); const at = e.lastIndexOf('@'); if (at < 1) return '';
  let local = e.slice(0, at).split('+')[0], domain = e.slice(at + 1);
  if (domain === 'googlemail.com') domain = 'gmail.com';
  if (domain === 'gmail.com') local = local.replace(/\./g, '');
  return local ? `${local}@${domain}` : '';
}
// Phone sign-in is for India only: any other number gets no identity key, so it can never claim the gift (defence in depth next to the Firebase SMS region policy).
const normPhone = (p) => { const d = String(p || '').replace(/\D/g, ''); return /^91[6-9]\d{9}$/.test(d) ? d : ''; };
const hash = (s) => crypto.createHash('sha256').update(s).digest('hex');
// Only VERIFIED identities count: a verified email, and/or a phone number (Firebase verifies phones by SMS).
function identityKeys(token) {
  const keys = [];
  if (token && token.email_verified === true) { const e = normEmail(token.email); if (e) keys.push(`e_${hash(e)}`); }
  if (token && token.phone_number) { const p = normPhone(token.phone_number); if (p) keys.push(`p_${hash(p)}`); }
  return keys;
}
module.exports = { normEmail, normPhone, identityKeys };
