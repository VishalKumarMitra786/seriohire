'use strict';
// R22 outreach (ADR 0007): the daily budget for employer emails. Same shape as mailcap.js, but its own document, because
// outreach goes by SMTP, not Resend, and must not use or consume the shared Resend budget (mailBudget/shared).
// The code ceiling is 20 a day and 200 in any rolling 31 days; the owner's dailyCap can only lower the day figure.
// A slot is taken before the send and never given back, so a retry or a failure can only make us send fewer.
const DAY = 864e5;
const CAPS = { day: 20, month: 200, windowDays: 31 };
const BUDGET = 'outreachState/cap';
const IST = 5.5 * 36e5;
const dayOf = (now) => new Date(now + IST).toISOString().slice(0, 10); // India date: the sender runs at 10:00 IST

// doc = { days: { 'YYYY-MM-DD': n } }. dayLimit can lower the daily ceiling, never raise it.
// Returns the new doc, or null when a cap is reached.
function reserve(doc, now, dayLimit = CAPS.day) {
  const today = dayOf(now);
  const first = dayOf(now - (CAPS.windowDays - 1) * DAY);
  const days = {};
  let month = 0;
  for (const [d, n] of Object.entries((doc && doc.days) || {})) {
    if (d < first || !(n > 0)) continue;
    days[d] = n; month += n;
  }
  const limit = Math.min(CAPS.day, Number.isFinite(dayLimit) ? Math.floor(dayLimit) : CAPS.day);
  if ((days[today] || 0) >= limit || month >= CAPS.month) return null;
  days[today] = (days[today] || 0) + 1;
  return { days };
}

// How many more can go today under the given limit (never above the code ceiling).
function usedToday(doc, now) {
  const n = doc && doc.days && doc.days[dayOf(now)];
  return n > 0 ? n : 0;
}

module.exports = { CAPS, BUDGET, reserve, usedToday, dayOf };
