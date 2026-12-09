// R28 "new" counts next to My jobs and My applications, in the menu and the home quick links. Opening a screen clears its count.
const OPENS = { '/myjobs': ['jobs'], '/my': ['status', 'invites'] };
export const badge = (n) => (n > 0 ? `<span class="new-badge">${n > 99 ? '99+' : n} new</span>` : '');

function paint(c) {
  const totals = { '#/myjobs': c.jobs, '#/my': c.status + c.invites };
  for (const [href, n] of Object.entries(totals)) {
    document.querySelectorAll(`#nav-list a[href="${href}"], .quick a[href="${href}"]`).forEach((a) => {
      a.querySelector('.new-badge')?.remove();
      if (n > 0) { a.append(' '); a.insertAdjacentHTML('beforeend', badge(n)); }
    });
  }
}

// Never throws and never blocks the page: a failed read just means no counts.
export async function showNews(store, key, main) {
  try {
    const u = store.session(); if (!u) return;
    const opened = OPENS[key];
    const c = await store.newCounts(!!opened);
    if (!c || !store.session()) return;
    const due = (opened || []).filter((k) => c[k] > 0);
    if (due.includes('invites')) {
      const h = [...main.querySelectorAll('h2')].find((x) => x.textContent === 'Invitations');
      if (h) h.insertAdjacentHTML('beforeend', ` ${badge(c.invites)}`);
    }
    if (due.length) { await store.seenNews(due); due.forEach((k) => { c[k] = 0; }); }
    paint(c);
  } catch { /* counts are a convenience */ }
}
