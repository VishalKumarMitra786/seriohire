// R23 site totals strip: what to show for the two public counters (docs/design/public-counter-and-inr.md part 1).
// Pure, so it is unit tested. Each number is shown on its own from STATS_MIN; a zero is never shown.
export const STATS_MIN = 1;
const nf = new Intl.NumberFormat('en-IN'); // fixed locale while we are INR-only: 1,240 and 1,23,456
const whole = (n) => Number.isSafeInteger(n) && n >= 0;

// stats: { jobsPosted, offersMade } or null. Returns { state: 'off' } (hide the strip) or { state: 'ready', jobs, offers, jobsText, offersText, fresh }.
export function statsView(stats) {
  if (!stats || !whole(stats.jobsPosted) || !whole(stats.offersMade)) return { state: 'off' };
  const jobs = stats.jobsPosted >= STATS_MIN, offers = stats.offersMade >= STATS_MIN;
  return { state: 'ready', jobs, offers, jobsText: nf.format(stats.jobsPosted), offersText: nf.format(stats.offersMade), fresh: !jobs && !offers };
}

// Writes the view into the strip markup in index.html. No live region, no animation: the text simply appears.
export function applyStats(root, view) {
  if (view.state === 'ready') {
    const $ = (id) => root.querySelector(id);
    $('#st-jobs').textContent = view.jobsText; $('#st-jobs').parentElement.hidden = !view.jobs;
    $('#st-offers').textContent = view.offersText; $('#st-offers').parentElement.hidden = !view.offers;
    $('#stats-body').hidden = view.fresh; $('#stats-new').hidden = !view.fresh;
  }
  root.dataset.state = view.state;
}
