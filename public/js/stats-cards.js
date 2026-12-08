// R23 home page totals: two calendar-page cards, "Jobs" and "Applicants" (docs/design/DESIGN-SYSTEM.md, Site totals).
// Pure, so it is unit tested. Each number is shown on its own from STATS_MIN; a zero is never written to the page.
export const STATS_MIN = 1;
const nf = new Intl.NumberFormat('en-IN'); // fixed locale while we are INR-only: 1,240 and 1,23,456
const whole = (n) => Number.isSafeInteger(n) && n >= 0;
const shown = (n) => (n >= STATS_MIN ? nf.format(n) : '');

// stats: { jobsPosted, applicants } or null. state: 'off' (unknown), 'fresh' (nothing yet) or 'ready' ('' means hide that card).
export function statsView(stats) {
  if (!stats || !whole(stats.jobsPosted) || !whole(stats.applicants)) return { state: 'off' };
  const jobs = shown(stats.jobsPosted), applicants = shown(stats.applicants);
  return jobs || applicants ? { state: 'ready', jobs, applicants } : { state: 'fresh' };
}

const card = (label, text, hide) => `<div class="cal${hide ? ' none' : ''}"><dt>${label}</dt><dd${text.length > 6 ? ' class="long"' : ''}>${text || '&nbsp;'}</dd></div>`;

// view.state may also be 'load': the same box, invisible, so nothing moves when the numbers arrive.
// A view already known to be 'off' renders nothing at all.
export function statsHtml({ state, jobs = '', applicants = '' }) {
  if (state === 'off') return '';
  const ready = state === 'ready';
  return `<section class="stats" id="stats" data-state="${state}" aria-label="Site totals">
    <div class="stats-body"><dl class="cals">${card('Jobs', jobs, ready && !jobs)}${card('Applicants', applicants, ready && !applicants)}</dl><p class="cals-note">Totals since we opened.</p></div>
    <p class="stats-new">We have just opened. Be the first to post.</p>
  </section>`;
}

// Fills a box that was rendered while the read was still running. A failed read keeps the empty space, so nothing shifts.
export function applyStats(el, view) {
  if (view.state === 'off') el.dataset.state = 'off';
  else el.outerHTML = statsHtml(view);
}
