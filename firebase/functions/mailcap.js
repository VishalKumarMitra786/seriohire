'use strict';
// One budget for every email we send through Resend (R26 notices and R28 updates). The free plan is 100 a day and 3,000 a month;
// we stop short of both. The month is a rolling 31 days, so no billing month can hold more, whenever it starts.
// A slot is taken before the send and never given back, so a retry or a failure can only make us send fewer.
const DAY = 864e5;
const CAPS = { day: 95, month: 2900, updatesDay: 60, updatesMonth: 2000, windowDays: 31 };
const BUDGET = 'mailBudget/shared';

// doc = { days: { 'YYYY-MM-DD': { all, updates } } }. kind is 'import' or 'updates'. Returns the new doc, or null when a cap is reached.
function reserve(doc, now, kind) {
  const today = new Date(now).toISOString().slice(0, 10);
  const first = new Date(now - (CAPS.windowDays - 1) * DAY).toISOString().slice(0, 10);
  const days = {};
  let month = 0, monthUpdates = 0;
  for (const [d, n] of Object.entries((doc && doc.days) || {})) {
    if (d < first) continue;
    days[d] = n; month += n.all || 0; monthUpdates += n.updates || 0;
  }
  const t = days[today] || { all: 0, updates: 0 };
  const updates = kind === 'updates' ? 1 : 0;
  if (t.all >= CAPS.day || month >= CAPS.month) return null;
  if (updates && (t.updates >= CAPS.updatesDay || monthUpdates >= CAPS.updatesMonth)) return null;
  days[today] = { all: t.all + 1, updates: t.updates + updates };
  return { days };
}

module.exports = { CAPS, BUDGET, reserve };
