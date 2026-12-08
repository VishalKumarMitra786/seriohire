// Builds one person's transaction history from their own records. Pure: no database calls, so it is easy to test.
// Row: { at, title, detail, credits (+/-/0), status: 'Paid'|'Pending'|'Not completed'|'Refunded'|'Done'|'Free'|<application status> }
const PENDING_MS = 30 * 60 * 1000; // an unpaid order younger than this is still being paid

function buildHistory({ orders = [], payments = [], ledger = [], jobs = [], talent = [], apps = [] }, now = Date.now()) {
  const rows = [];
  const paidOrders = new Map(payments.map((p) => [p.orderId, p]));
  for (const o of orders) {
    const p = paidOrders.get(o.id);
    const money = o.amount != null ? `${(o.amount / 100).toLocaleString('en-US')} ${o.currency}` : '';
    if (p) rows.push({ at: p.at || o.created, title: `Bought ${o.credits} credit${o.credits === 1 ? '' : 's'}`, detail: money, credits: o.credits, status: 'Paid' });
    else rows.push({ at: o.created, title: `Buy ${o.credits} credit${o.credits === 1 ? '' : 's'}`, detail: money, credits: 0,
      status: now - o.created < PENDING_MS ? 'Pending' : 'Not completed' });
  }
  for (const l of ledger) {
    if (l.reason === 'payment-refund' || l.reason === 'payment-dispute') rows.push({ at: l.at, title: l.reason === 'payment-refund' ? 'Payment refunded' : 'Payment disputed', detail: '', credits: l.delta, status: 'Refunded' });
    else if (l.reason === 'welcome') rows.push({ at: l.at, title: 'Welcome credits', detail: 'Free to get you started', credits: l.delta, status: 'Added' });
    else if (l.reason === 'no-response-refund') rows.push({ at: l.at, title: 'Credit returned', detail: 'No reply to your application', credits: l.delta, status: 'Refunded' });
    else if (l.reason === 'unclaimed-job-refund') rows.push({ at: l.at, title: 'Credit returned', detail: 'The employer had not signed in', credits: l.delta, status: 'Refunded' }); // R26
  }
  for (const j of jobs) rows.push({ at: j.created, title: 'Posted a job', detail: j.title, credits: j.ownerFree ? 0 : -1, status: j.ownerFree ? 'Free' : 'Done' });
  for (const t of talent) rows.push({ at: t.created, title: 'Posted skills', detail: t.headline, credits: t.ownerFree ? 0 : -1, status: t.ownerFree ? 'Free' : 'Done' });
  for (const a of apps) rows.push({ at: a.created, title: 'Applied to a job', detail: a.jobTitle, credits: a.free ? 0 : -1, status: a.free ? 'Free' : cap(a.status) });
  return rows.filter((r) => r.at).sort((a, b) => b.at - a.at).slice(0, 100);
}
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : 'Applied');

module.exports = { buildHistory, PENDING_MS };
