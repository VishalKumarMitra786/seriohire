// Pure markup helpers for the home page (R20). No data access: the caller passes the session and the job list it already loaded.
export const firstName = (name = '') => String(name || '').trim().split(/\s+/)[0] || '';
export const creditWord = n => `credit${n === 1 ? '' : 's'}`;
export const greeting = name => { const f = firstName(name); return f ? `Hi, ${f}` : 'Welcome back'; };

// R25: once per device, after an email-link sign-in, only when passkeys are on and supported. Plain content, no live region; both actions are secondary.
export const PASSKEY_NUDGE = `
      <section class="facts" id="pk-nudge" aria-labelledby="pk-nudge-h"><p><strong id="pk-nudge-h">Use fingerprint or face next time</strong></p><p>Add a passkey. It takes a few seconds.</p>
        <div class="actions"><button class="btn secondary" type="button" id="pk-dismiss">Dismiss</button><a class="btn secondary" href="#/security" id="pk-nudge-add">Add passkey</a></div></section>`;

// R27: shown on every screen where an action is paused. The h1 there points to it (aria-describedby="paused-note"), so it is read on arrival.
export const PAUSED_NOTE = '<div class="facts" id="paused-note"><p><strong>Paused for now</strong></p><p>No new posts, applications, invitations or payments. You can still read pages. Your credits are safe.</p></div>';

// The signed-in start panel: greeting, balance, three actions, three quick links, and a note at zero credits.
export function welcomeHtml(u, esc, { security = false, nudge = false, totals = '', paused = false } = {}) {
  const n = Number(u.credits) || 0; const zero = !(n > 0);
  const btn = (href, text, primary) => `<a class="btn${primary ? '' : ' secondary'}" href="${href}">${text}</a>`;
  const paid = (...a) => (paused ? '' : btn(...a)); // R27: no button that leads to a refused action
  return `
      <section class="welcome" aria-labelledby="h">
        <div>
          <h1 id="h" tabindex="-1" aria-describedby="bal${paused ? ' paused-note' : ''}">${esc(greeting(u.name))}</h1>${paused ? PAUSED_NOTE : ''}
          <div class="card balance"><p class="muted">Your credits</p>
            <p class="big" id="bal"><strong class="credit">${n}</strong><span class="sr-only"> ${creditWord(n)}</span></p>
            <p class="muted">1 credit = 1 post or application.</p>
            ${paid('#/wallet', 'Buy credits', zero)}</div>
        </div>
        <div>
          <h2>What do you want to do?</h2>
          <div class="stack">${paid('#/post', 'Post job', !zero)}${paid('#/looking', 'Post skills')}${btn('#/talent', 'Find people')}</div>
          <nav class="quick" aria-label="Your pages"><ul><li><a href="#/myjobs">My jobs</a></li><li><a href="#/my">My applications</a></li><li><a href="#/wallet">Credits</a></li><li><a href="#/emails">Email updates</a></li>${security ? '<li><a href="#/security">Security</a></li>' : ''}</ul></nav>
          ${totals}
        </div>
      </section>${!zero && nudge ? PASSKEY_NUDGE : ''}${zero && !paused ? '\n      <div class="facts" role="status"><p>You have 0 credits. Buy 1 to post or apply.</p></div>' : ''}`;
}

// What to show when the list is empty.
export function emptyJobsHtml({ filtered, signedIn }) {
  if (filtered) return '<p>No jobs match. Try a shorter keyword or clear the location. <a href="#/">Clear search</a></p>';
  return signedIn ? '<p>No jobs yet. Check back soon, or <a href="#/looking">post your skills</a>.</p>' : '<p>No jobs yet. Check back soon.</p>';
}
