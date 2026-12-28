import { store, STATUSES, LIMITS, RULES } from './data.js';
import { PAUSED_MSG } from './store.js';
import { packsFor, money } from './pricing.js';
import { LEGAL, UPDATED } from './legal.js';
import { welcomeHtml, emptyJobsHtml, PAUSED_NOTE } from './home.js';
import * as CFG from './config.js';
import { passkeyEnabled, webauthnSupported, conditionalAvailable, createPasskey, getPasskey, kindOf } from './passkey.js';
import { statsView, statsHtml, applyStats } from './stats-cards.js';
import { addedLabel } from './import-rules.js';
import { showNews } from './news.js';
import { ALL_CURRENCIES, viewerCurrency, setViewerCurrency, convert, multiCurrency } from './currency.js';

const $main = document.getElementById('main');
const $nav = document.getElementById('nav-list');
const $live = document.getElementById('live');

const $ = id => document.getElementById(id);
const esc = (s = '') => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const when = t => new Date(t).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
const label = s => s[0].toUpperCase() + s.slice(1);
// R26: shown on every post SerioHire added that the person has not taken over.
const addedNote = x => x.unclaimed && x.ownerName ? `<p class="added">${esc(addedLabel(x.ownerName))}</p>` : '';
const heldApp = a => String(a.jobOwner || '').startsWith('unclaimed:');
// R26: what My applications says about a held application: waiting (with the date), or what happened to it.
const heldWait = a => `<p class="muted">Until ${when(a.refundDueAt || a.created)}. If they have not confirmed by then, your resume is deleted${a.free ? '' : ' and your 1 credit goes back to your wallet'}.</p>`;
const heldDone = a => a.ownClosed ? `<span class="badge">Closed</span> This is your own job. ${a.refunded ? 'Credit returned, resume deleted.' : 'Resume deleted.'}` : a.jobTitle === 'Removed post' ? `<span class="badge">Post removed</span> ${a.refunded ? 'Credit returned, resume deleted.' : 'Resume deleted.'}` : `<span class="badge">Not delivered</span> The employer had not signed in. ${a.refunded ? 'Credit returned, resume deleted.' : 'Resume deleted.'}`;
const importCtx = () => ({ store, esc, render });
// R27: is the site paused? A failed read means no; the server refuses anyway.
const isPaused = () => Promise.resolve(store.sitePaused?.()).then(p => p === true, () => false);
const h1 = (text, paused) => `<h1 id="h"${paused ? ' aria-describedby="paused-note"' : ''}>${text}</h1>${paused ? PAUSED_NOTE : ''}`;
// An action refused because the pause began after the page was drawn: draw it again so the note shows.
const refused = x => { say(x.message); if (x.message === PAUSED_MSG) render(); };
// Move to a page and draw it once: a new address draws through hashchange, the same address needs a direct draw.
// Doing both drew twice, which closed the Menu and pulled focus back to the heading.
const go = h => { if (location.hash === h) render(); else location.hash = h; };
// Show packages in the visitor's currency (INR in India); if the job was listed in another currency, show the original too.
// R24: with the switch off there is no Currency field; the code always stores INR. With it on, the select returns.
const currencyField = () => multiCurrency() ? `<label for="cur">Currency</label><select id="cur">${ALL_CURRENCIES.map(c => `<option ${c === viewerCurrency() ? 'selected' : ''}>${c}</option>`).join('')}</select>` : '';
const pkgHint = optional => multiCurrency() ? `(per year${optional ? ', optional' : ''})` : `(\u20B9 per year${optional ? ', optional' : ''})`;
const formCurrency = () => multiCurrency() ? $('cur').value : 'INR';
const pkg = j => { const v = viewerCurrency(); const orig = money(j.expected, j.currency);
  if (v === j.currency) return orig;
  return `≈ ${money(convert(j.expected, j.currency, v), v, { approx: true })} (listed as ${orig})`; };

// R18: only the methods listed in SIGNIN_METHODS (config.js) are shown; unknown values are ignored, empty falls back to email.
const SIGNIN_METHODS = CFG.SIGNIN_METHODS;
const signinMethods = () => { const on = ['email', 'google', 'phone'].filter((m) => SIGNIN_METHODS.includes(m)); return on.length ? on : ['email']; };

// R25: passkey UI is on when listed (and, on Firebase, on the server's origin); using it also needs WebAuthn in the browser.
const pkListed = () => passkeyEnabled({ methods: SIGNIN_METHODS, mode: store.mode, origin: CFG.PASSKEY_ORIGIN });
const pkOn = () => pkListed() && webauthnSupported();
const PK_WAIT = 'Waiting for your device. Use your fingerprint, face or screen lock.';
const PK_GENERIC = 'That did not work. Try again, or send yourself a sign-in link.';
const PK_DONE_KEY = 'jb_pk_nudge';
const flagGet = k => { try { return localStorage.getItem(k) === '1'; } catch { return false; } };
const flagSet = k => { try { localStorage.setItem(k, '1'); } catch { /* storage may be blocked */ } };
const byGet = () => { try { return sessionStorage.getItem('jb_by'); } catch { return null; } };
// aria-disabled (not disabled) keeps keyboard focus on the button while the device prompt is open.
const pkBusy = (b, on) => { b.setAttribute('aria-disabled', String(on)); on ? b.setAttribute('aria-busy', 'true') : b.removeAttribute('aria-busy'); };
let condAbort = null;
const dayLong = t => new Date(t).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

const ICONS = {
  pin: '<path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.4"/>',
  coin: '<rect x="3.5" y="6.5" width="17" height="11" rx="2.5"/><circle cx="12" cy="12" r="2.6"/><path d="M6.5 9.5v.01M17.5 14.5v.01"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M8 3v4M16 3v4M3.5 10h17"/>',
  user: '<circle cx="12" cy="8" r="3.6"/><path d="M5 20c.6-3.7 3.5-5.6 7-5.6s6.4 1.9 7 5.6"/>',
};
const icon = n => `<svg class="ico" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${ICONS[n]}</svg>`;
const fact = (ic, name, text) => `<div><dt class="sr-only">${name}</dt><dd>${icon(ic)}<span>${text}</span></dd></div>`;
const HERO_ART = `<svg class="hero-art" viewBox="0 0 360 300" aria-hidden="true" focusable="false">
  <rect class="a-bg" x="4" y="4" width="352" height="292" rx="28"/>
  <path class="a-link" d="M118 105C158 105 150 105 190 105M118 205C158 205 150 205 190 205M118 105C150 105 160 205 190 205M118 205C150 205 160 105 190 105"/>
  <circle class="a-node" cx="154" cy="155" r="17"/><path class="a-tick" d="M146 155l6 6 11-12"/>
  <g class="a-ink"><circle cx="82" cy="88" r="15"/><path d="M52 132c2-17 15-25 30-25s28 8 30 25z"/><circle cx="82" cy="188" r="15"/><path d="M52 232c2-17 15-25 30-25s28 8 30 25z"/></g>
  <g class="a-card"><rect x="190" y="68" width="136" height="74" rx="14"/><rect x="190" y="168" width="136" height="74" rx="14"/></g>
  <g class="a-line"><path d="M208 90h60M208 108h96M208 124h44M208 190h72M208 208h96M208 224h40"/></g>
</svg>`;

function say(msg) { $live.textContent = ''; setTimeout(() => ($live.textContent = msg), 30); }
function fail(el, e) { el.textContent = e.message === 'NO_CREDITS' ? '' : e.message; if (e.message === 'NO_CREDITS') el.innerHTML = 'You are out of credits. <a href="#/wallet">Buy credits</a> to continue.'; }
function openFile(url, name) {
  if (url.startsWith('data:')) { const a = document.createElement('a'); a.href = url; a.download = name || 'file'; document.body.append(a); a.click(); a.remove(); }
  else window.open(url, '_blank', 'noopener');
}
function fileLink(f, text) { return f ? `<a href="${f.data}" download="${esc(f.name)}">${esc(text)} (${esc(f.name)})</a>` : ''; }

// R21: the credit count in the header row (shown under 48rem; the nav copy is hidden there so it is read once).
function renderHdrCredits(u, route) {
  const el = $('hdr-credits'); el.hidden = !u;
  if (!u) return;
  el.innerHTML = `<span class="credit-pill"><span class="credit">${u.credits}</span><span class="cw"> credit${u.credits === 1 ? '' : 's'}</span></span>`;
  if (route.split('?')[0] === '#/wallet') el.setAttribute('aria-current', 'page'); else el.removeAttribute('aria-current');
}

function renderNav() {
  const u = store.session(); const route = location.hash || '#/';
  const link = (href, text) => `<li><a href="${href}" ${route.split('?')[0] === href ? 'aria-current="page"' : ''}>${text}</a></li>`;
  $nav.innerHTML = link('#/', 'Jobs') +
    (u ? link('#/talent', 'Find people') + link('#/post', 'Post job') + link('#/looking', 'Post skills') + link('#/myjobs', 'My jobs') + link('#/my', 'My applications') +
      link('#/wallet', `<span class="credit-pill"><span class="credit">${u.credits}</span> credit${u.credits === 1 ? '' : 's'}</span>`)
      : link('#/signin', 'Sign in'));
  if (multiCurrency()) $nav.insertAdjacentHTML('beforeend', `<li><label class="sr-only" for="vc">Display currency</label><select id="vc" class="vc">${ALL_CURRENCIES.map(c => `<option ${c === viewerCurrency() ? 'selected' : ''}>${c}</option>`).join('')}</select></li>`);
  renderHdrCredits(u, route); renderAccount(u, route);
  document.getElementById('vc')?.addEventListener('change', e => { setViewerCurrency(e.target.value); render(false).then(() => document.getElementById('vc')?.focus()); });
  document.getElementById('out')?.addEventListener('click', async () => { await store.signOut(); go('#/'); });
}

// R28 account menu: a round initials button opens a disclosure list (Security, Email notifications, Credits, Sign out).
const initials = (name) => { const w = String(name || '?').trim().split(/\s+/); return ((w[0][0] || '?') + (w.length > 1 ? w[w.length - 1][0] : '')).toUpperCase(); };
function renderAccount(u, route) {
  const box = $('acct'); box.hidden = !u; setAcct(false);
  if (!u) return;
  const btn = $('acct-btn'); btn.textContent = initials(u.name); btn.setAttribute('aria-label', `${initials(u.name)}, account menu for ${u.name}`);
  const at = route.split('?')[0], item = (href, text) => `<li><a href="${href}" ${at === href ? 'aria-current="page"' : ''}>${text}</a></li>`;
  $('acct-menu').innerHTML = (pkListed() ? item('#/security', 'Security') : '') + item('#/emails', 'Email notifications') + item('#/wallet', 'Credits') + '<li><button id="out" type="button">Sign out</button></li>';
}
const acctBtn = $('acct-btn'), acctBox = $('acct');
function setAcct(open) { acctBtn.setAttribute('aria-expanded', String(open)); }
const acctOpen = () => acctBtn.getAttribute('aria-expanded') === 'true';
acctBtn.addEventListener('click', () => { const o = !acctOpen(); setAcct(o); if (o) setMenu(false); });
acctBox.addEventListener('click', e => { if (acctOpen() && e.target.closest('#acct-menu a, #out')) { setAcct(false); acctBtn.focus(); } });
acctBox.addEventListener('focusout', e => { if (acctOpen() && e.relatedTarget && !acctBox.contains(e.relatedTarget)) setAcct(false); });
addEventListener('click', e => { if (acctOpen() && !acctBox.contains(e.target)) setAcct(false); });
addEventListener('keydown', e => { if (e.key === 'Escape' && acctOpen()) { const inside = acctBox.contains(document.activeElement); setAcct(false); if (inside) acctBtn.focus(); } });
addEventListener('hashchange', () => setAcct(false));

// R21: Menu disclosure. State is aria-expanded on the button; CSS reads it.
const menuBtn = $('menu-btn'), siteNav = $('site-nav');
const setMenu = open => menuBtn.setAttribute('aria-expanded', String(open));
const menuOpen = () => menuBtn.getAttribute('aria-expanded') === 'true';
menuBtn.addEventListener('click', () => { setMenu(!menuOpen()); if (menuOpen()) setAcct(false); });
siteNav.addEventListener('click', e => { if (menuOpen() && e.target.closest('a,#out')) { setMenu(false); menuBtn.focus(); } });
addEventListener('keydown', e => { if (e.key === 'Escape' && menuOpen()) { const inside = siteNav.contains(document.activeElement); setMenu(false); if (inside) menuBtn.focus(); } });
addEventListener('hashchange', () => setMenu(false));
matchMedia('(min-width:78rem)').addEventListener('change', e => { if (e.matches) setMenu(false); });

// Account button position: last in the header on desktop (after the credits pill); right after Menu on small screens, where it sits above the opened Menu panel. Moving the node keeps Tab order equal to visual order in both layouts.
const wideHdr = matchMedia('(min-width:78rem)');
function placeAcct() { if (wideHdr.matches) { if (acctBox.previousElementSibling !== siteNav) siteNav.after(acctBox); } else if (acctBox.previousElementSibling !== menuBtn) menuBtn.after(acctBox); }
wideHdr.addEventListener('change', placeAcct); placeAcct();

// R25 sign-in: the Use passkey button (modal prompt) and, when the browser offers it, the autofill suggestion on the email field.
function pkSignInMessage(x) {
  const k = kindOf(x);
  if (k === 'cancelled' || k === 'aborted' || k === 'unsupported') return 'Passkey sign-in did not finish. Try again, or use the email link below.';
  if (x && x.message === PK_GENERIC) return 'We could not find a passkey for this device. Use the email link below. After you sign in, you can add a passkey.';
  return 'Something went wrong on our side. Try again, or use the email link below.';
}
async function pkAttempt(done, { mediation, signal } = {}) {
  const { ceremonyId, options } = await store.passkeyAuthOptions();
  const response = await getPasskey(options, { mediation, signal });
  await store.passkeySignIn({ ceremonyId, response });
  say('Signed in.'); done();
}
function passkeySignInUi(done) {
  const b = $('pk');
  b.addEventListener('click', async () => {
    if (b.getAttribute('aria-disabled') === 'true') return;
    condAbort?.abort(); $('err').textContent = ''; $('msg').textContent = PK_WAIT; pkBusy(b, true);
    try { await pkAttempt(done); } catch (x) { $('msg').textContent = ''; $('err').textContent = pkSignInMessage(x); } finally { pkBusy(b, false); }
  });
  document.getElementById('f')?.addEventListener('submit', () => condAbort?.abort(), true);
  conditionalAvailable().then(ok => {
    const email = $('email'); if (!ok || !email) return;
    email.setAttribute('autocomplete', 'username webauthn');
    condAbort = new AbortController();
    pkAttempt(done, { mediation: 'conditional', signal: condAbort.signal }).catch(() => { /* a background request never shows a message */ });
  });
}

// R23: the public totals, read once per page load and only when the home page asks (the store also caches them for the session).
// The page never waits for them and any failure is silent.
let statsNow = { state: 'load' }, statsRead = null;
const loadStats = () => statsRead || (statsRead = (async () => {
  try { statsNow = statsView(await store.siteStats()); } catch { statsNow = { state: 'off' }; }
  return statsNow;
})());

const views = {
  '/': async () => {
    const q = new URLSearchParams(location.hash.split('?')[1] || '');
    const [jobs, paused] = await Promise.all([store.listJobs({ q: q.get('q') || '', location: q.get('loc') || '' }), store.session() ? isPaused() : false]);
    const u = store.session(); const filtered = !!(q.get('q') || q.get('loc'));
    if (!filtered) loadStats();
    const totals = filtered ? '' : statsHtml(statsNow);
    const actions = `<a class="btn" href="#/signin">Sign up</a><a class="btn secondary" href="#open-jobs" id="to-jobs">Browse jobs</a>`;
    const visitorTop = `
      <section class="hero" aria-labelledby="h">
        <div>
          <h1 id="h">Hire or get hired. <mark>Seriously.</mark></h1>
          <p class="lead">Find a job or find people.</p>
          <div class="actions">${actions}</div>
          <p class="fine">1 credit per post or application.${multiCurrency() ? '' : ' A credit costs \u20B910.'}</p>
          ${totals}
        </div>
        ${HERO_ART}
      </section>
      <section class="band" aria-labelledby="how"><h2 id="how">How it works</h2>
        <ol class="steps"><li><strong>Sign up</strong></li><li><strong>Post a job or your skills</strong></li><li><strong>Get replies</strong></li></ol></section>
      <section class="band soft" aria-labelledby="why"><h2 id="why">Why a credit?</h2>
        <p>A small fee keeps fake and spam posts out. <a href="#/refunds">Refund policy</a></p></section>`;
    const top = filtered ? h1('Open jobs', paused) : u ? welcomeHtml(u, esc, { security: pkListed(), nudge: pkOn() && byGet() === 'email' && !flagGet(PK_DONE_KEY), totals, paused }) : visitorTop;
    const listHead = filtered ? '<h2 class="sr-only" id="open-jobs">Results</h2>' : '<h2 id="open-jobs" tabindex="-1">Open jobs</h2>';
    return { title: filtered ? 'Open jobs' : u ? 'Home' : 'Hire or get hired. Seriously.', html: `
      ${top}
      <section aria-labelledby="open-jobs">
      ${listHead}
      <form class="card row" role="search" aria-label="Filter jobs" id="filter">
        <div class="grow"><label for="q">Keyword</label><input id="q" name="q" value="${esc(q.get('q') || '')}"></div>
        <div class="grow"><label for="loc">Location</label><input id="loc" name="loc" value="${esc(q.get('loc') || '')}"></div>
        <button class="btn" id="go" type="submit">Search</button>
      </form>
      <p class="muted" id="count" tabindex="-1" aria-live="polite"${paused ? ' aria-describedby="paused-note"' : ''}>${jobs.length} job${jobs.length === 1 ? '' : 's'} found</p>
      <div class="cards">${jobs.map(j => `<article class="card item"><h3 class="ct">${esc(j.title)}</h3>${addedNote(j)}
        <dl class="info">${fact('pin', 'Location', esc(j.location))}${fact('coin', 'Expected package', esc(pkg(j)))}${fact('calendar', 'Posted', when(j.created))}</dl>
        <p>${esc(j.description)}</p>
        <div class="actions">${fileLink(j.jd, 'Download job description')}${u ? `<button class="btn secondary" type="button" data-report="${j.id}" aria-label="Report ${esc(j.title)}">Report</button>` : ''}
        ${u ? (paused ? '' : `<a class="btn" href="#/apply/${j.id}" aria-label="Apply for ${esc(j.title)}">Apply</a>`)
          : `<a href="#/signin" aria-label="Sign in to apply for ${esc(j.title)}">Sign in</a>`}</div></article>`).join('') || emptyJobsHtml({ filtered, signedIn: !!u && !paused })}</div>
      </section>`,
      after() { // R26: owners only, and only while import is on; added after the page so nobody waits for it.
        if (u) Promise.resolve(store.importAccess?.()).then(a => { const ul = $main.querySelector('.quick ul'); if (a?.owner && a.enabled && ul && !ul.querySelector('[href="#/import"]')) ul.insertAdjacentHTML('beforeend', '<li><a href="#/import">Add post</a></li>'); }).catch(() => {});
        if (!filtered) loadStats().then(v => { const el = $('stats'); if (el?.dataset.state === 'load') applyStats(el, v); });
        document.getElementById('pk-dismiss')?.addEventListener('click', () => { flagSet(PK_DONE_KEY); $('pk-nudge').remove(); document.querySelector('.quick a[href="#/security"]')?.focus(); say('Reminder dismissed.'); });
        document.getElementById('pk-nudge-add')?.addEventListener('click', () => flagSet(PK_DONE_KEY));
        document.getElementById('to-jobs')?.addEventListener('click', e => { e.preventDefault(); const t = document.getElementById('open-jobs'); t.scrollIntoView({ behavior: 'auto' }); t.focus(); });
        $main.querySelectorAll('[data-report]').forEach(b => b.addEventListener('click', async () => { try { await store.reportJob(b.dataset.report); say('Thanks, the job was reported.'); render(false); } catch (x) { say(x.message); } }));
        document.getElementById('filter').addEventListener('submit', e => { e.preventDefault(); const f = new FormData(e.target); focusCount = true; const h = `#/?q=${encodeURIComponent(f.get('q'))}&loc=${encodeURIComponent(f.get('loc'))}`; go(h); }); } };
  },

  // R25 Security page: add, list and remove passkeys. The server stores and deletes them; this page only asks.
  '/security': async () => {
    const u = store.session(); if (!u) return redirect('#/signin');
    if (!pkListed()) return redirect('#/');
    let rows = null; try { rows = await store.listPasskeys(); } catch { rows = null; }
    const can = webauthnSupported();
    const count = rows ? `${rows.length} passkey${rows.length === 1 ? '' : 's'}` : '';
    const card = p => `<article class="card item" data-pk="${esc(p.id)}"><h3 class="ct" tabindex="-1">${esc(p.name)}</h3>
        <dl class="info">${fact('calendar', 'Added', dayLong(p.createdAt))}${fact('calendar', 'Last used', p.lastUsedAt ? dayLong(p.lastUsedAt) : 'Not used yet')}</dl>
        <div class="actions" data-actions><button class="btn secondary" type="button" data-rm aria-label="Remove passkey ${esc(p.name)}">Remove</button></div></article>`;
    const form = can ? `<form class="card" id="pkf" novalidate>
        <p id="pk-err" class="error" role="alert"></p>
        <p class="muted">Adding a passkey is free. It does not use credits.</p>
        <div class="row"><div class="grow"><label for="pkn">Name <span class="hint">(optional)</span></label><input id="pkn" maxlength="40" autocomplete="off" placeholder="My phone"></div>
        <button class="btn" type="submit" id="pk-add">Add passkey</button></div></form>`
      : '<div class="facts"><p>This browser cannot use passkeys. Try another browser or device. Email links still work.</p></div>';
    const list = rows === null ? '<div class="facts" role="alert"><p>We could not load your passkeys. Reload the page to try again.</p></div>'
      : rows.length ? `<div class="cards">${rows.map(card).join('')}</div>`
      : '<div class="facts"><p>You have no passkeys yet. You can always sign in with an email link.</p></div>';
    return { title: 'Security', html: `
      <h1 id="h">Security</h1><p class="lead">Sign in with your fingerprint, face or screen lock.</p>
      <h2>Add a passkey</h2>${form}
      <h2 id="pk-list" tabindex="-1">Your passkeys</h2>
      <p id="pk-rerr" class="error" role="alert"></p><p id="pk-msg" class="muted" role="status">${count}</p>${list}`,
      after() {
        const after = async (msg, focus) => { await render(false); $('pk-msg').textContent = msg; focus(); };
        $('pkf')?.addEventListener('submit', async e => {
          e.preventDefault(); const b = $('pk-add'); if (b.getAttribute('aria-disabled') === 'true') return;
          $('pk-err').textContent = ''; $('pk-msg').textContent = PK_WAIT; pkBusy(b, true);
          try {
            const { ceremonyId, options } = await store.passkeyRegisterOptions();
            const response = await createPasskey(options);
            const row = await store.passkeyRegisterVerify({ ceremonyId, response, name: $('pkn').value });
            await after('Passkey added. Next time, choose Use passkey on the sign-in page.', () => document.querySelector(`[data-pk="${CSS.escape(row.id)}"] h3`)?.focus());
          } catch (x) {
            const k = kindOf(x); $('pk-msg').textContent = count;
            $('pk-err').textContent = k === 'cancelled' || k === 'aborted' ? 'Nothing was added. Choose Add passkey to try again.'
              : k === 'exists' ? 'This device already has a passkey for you. Remove it first, or add one on another device.'
              : k === 'unsupported' ? 'This device cannot make a passkey. Try another device.' : (x && x.message) || 'Something went wrong.';
            pkBusy(b, false);
          }
        });
        $main.querySelectorAll('[data-pk]').forEach(c => {
          const id = c.dataset.pk, name = c.querySelector('h3').textContent, bar = c.querySelector('[data-actions]'), orig = bar.innerHTML;
          const restore = () => { bar.innerHTML = orig; bar.querySelector('[data-rm]').focus(); bind(); };
          const bind = () => bar.querySelector('[data-rm]').addEventListener('click', () => {
            const last = rows.length === 1;
            bar.innerHTML = `<p>Remove ${esc(name)}? ${last ? 'This is your last passkey. You can still sign in with an email link.' : 'You can add it again later.'}</p>
              <button class="btn secondary" type="button" data-keep>Keep</button><button class="btn secondary" type="button" data-yes>Remove</button>`;
            const keep = bar.querySelector('[data-keep]'), yes = bar.querySelector('[data-yes]'); keep.focus();
            keep.addEventListener('click', restore);
            yes.addEventListener('click', async () => {
              if (yes.getAttribute('aria-disabled') === 'true') return;
              $('pk-rerr').textContent = ''; $('pk-msg').textContent = 'Removing passkey.'; pkBusy(yes, true);
              try { await store.removePasskey({ id }); await after(`Passkey ${name} removed.${last ? ' You can still sign in with an email link.' : ''}`, () => $('pk-list').focus()); }
              catch { $('pk-msg').textContent = count; $('pk-rerr').textContent = 'We could not remove it. Try again.'; pkBusy(yes, false); yes.focus(); }
            });
          });
          c.addEventListener('keydown', e => { if (e.key === 'Escape' && !bar.querySelector('[data-rm]')) { e.stopPropagation(); restore(); } });
          bind();
        });
      } };
  },

  '/looking': async () => {
    const u = store.session(); if (!u) return redirect('#/signin');
    const [mine, paused] = await Promise.all([store.myTalent(), isPaused()]);
    return { title: "I'm looking for work", html: `
      ${h1("I'm looking for work", paused)}
      <p>Tell employers what you can do. Posters browse these posts and invite you to their jobs. Your email and phone stay private; you decide whether to apply.</p>
      ${paused ? '' : `<form class="card" id="f" novalidate>
        <label for="hd">Role you want</label><input id="hd" required maxlength="80">
        <label for="l">Location <span class="hint">(city, country, or Remote)</span></label><input id="l" required maxlength="80" autocomplete="off">
        <label for="sk">Skills <span class="hint">(separate with commas, up to ${RULES.skillsMax})</span></label><input id="sk" required autocomplete="off">
        ${currencyField()}
        <label for="e">Expected package <span class="hint">${pkgHint(true)}</span></label><input id="e" type="number" inputmode="numeric" min="0">
        <label for="a">About you <span class="hint">(up to ${LIMITS.descMax} characters; no links, emails or phone numbers)</span></label><textarea id="a" maxlength="${LIMITS.descMax}"></textarea>
        <label style="font-weight:400"><input type="checkbox" id="lo" style="width:auto;min-height:0"> I recently lost my job. <span class="hint">Employers see this and you are shown first.</span></label>
        <p id="err" class="error" role="alert"></p>
        <p class="card pay">Posting uses <strong>1 credit</strong>. You have <strong>${u.credits}</strong>. It stays visible for ${RULES.talentDays} days.</p>
        <button class="btn" type="submit">Post</button>
      </form>`}
      <h2>My posts</h2>
      ${mine.map(t => `<article class="card"><h3 style="margin:0">${esc(t.headline)} ${t.open && t.expires > Date.now() ? '' : '<span class="badge">Closed</span>'}</h3>${addedNote(t)}
        <p class="muted">${esc(t.location)} · ${esc((t.skills || []).join(', '))}</p>${t.open && t.expires > Date.now() ? `<button class="btn secondary" type="button" data-closet="${t.id}">Close this post</button>` : ''}</article>`).join('') || '<p>No posts yet.</p>'}`,
      after() {
        document.getElementById('f')?.addEventListener('submit', async e => { e.preventDefault(); const sb = e.target.querySelector('.btn'); if (sb?.disabled) return; if (sb) sb.disabled = true;
          try { await store.createTalent({ headline: $('hd').value, location: $('l').value, skills: $('sk').value, currency: formCurrency(), expected: $('e').value, about: $('a').value, laidOff: $('lo').checked });
            say('Posted. Employers can now find you.'); render(false); } catch (x) { if (sb) sb.disabled = false; fail($('err'), x); } });
        $main.querySelectorAll('[data-closet]').forEach(b => b.addEventListener('click', async () => { await store.closeTalent(b.dataset.closet); say('Post closed.'); render(false); })); } };
  },

  '/talent': async () => {
    const u = store.session(); if (!u) return redirect('#/signin');
    const q = new URLSearchParams(location.hash.split('?')[1] || '');
    const [people, jobs, paused] = await Promise.all([store.listTalent({ q: q.get('q') || '', location: q.get('loc') || '' }), store.myJobs(), isPaused()]);
    const open = jobs.filter(j => j.open && !j.unclaimed && (j.expires || Infinity) > Date.now()); // R26: no inviting from added jobs
    return { title: 'Find people', html: `
      ${h1('People looking for work', paused)}
      <form class="card row" role="search" aria-label="Filter people" id="filter">
        <div class="grow"><label for="q">Skill or role</label><input id="q" name="q" value="${esc(q.get('q') || '')}"></div>
        <div class="grow"><label for="loc">Location</label><input id="loc" name="loc" value="${esc(q.get('loc') || '')}"></div>
        <button class="btn" id="go" type="submit">Search</button>
      </form>
      <p class="muted" aria-live="polite">${people.length} ${people.length === 1 ? 'person' : 'people'} found</p>
      <div class="cards">${people.map(t => `<article class="card item"><h2 class="ct">${esc(t.headline)} ${t.laidOff ? '<span class="badge">Recently lost job</span>' : ''}</h2>${addedNote(t)}${t.unclaimed ? '<p class="muted">Invitations are held until they confirm.</p>' : ''}
        <dl class="info">${fact('user', 'Name', esc(t.ownerName))}${fact('pin', 'Location', esc(t.location))}${t.expected ? fact('coin', 'Expected package', esc(money(t.expected, t.currency))) : ''}</dl>
        ${(t.skills || []).length ? `<ul class="chips" aria-label="Skills">${t.skills.map(k => `<li>${esc(k)}</li>`).join('')}</ul>` : ''}
        ${t.about ? `<p>${esc(t.about)}</p>` : ''}
        ${paused ? '' : open.length ? `<div class="actions"><label class="sr-only" for="j${t.id}">Job to invite ${esc(t.ownerName)} to</label>
          <select id="j${t.id}" style="width:auto">${open.map(j => `<option value="${j.id}">${esc(j.title)}</option>`).join('')}</select>
          <button class="btn" type="button" data-invite="${t.id}" aria-label="Invite ${esc(t.ownerName)}">Invite to apply</button></div>` : '<p class="muted"><a href="#/post">Post a job</a> to invite people.</p>'}</article>`).join('') || '<p>No one matches yet.</p>'}</div>`,
      after() {
        document.getElementById('filter').addEventListener('submit', e => { e.preventDefault(); const f = new FormData(e.target); location.hash = `#/talent?q=${encodeURIComponent(f.get('q'))}&loc=${encodeURIComponent(f.get('loc'))}`; });
        $main.querySelectorAll('[data-invite]').forEach(b => b.addEventListener('click', async () => { if (b.disabled) return; b.disabled = true;
          try { await store.invite(b.dataset.invite, $('j' + b.dataset.invite).value); say(people.find(p => p.id === b.dataset.invite)?.unclaimed ? 'Invitation held until they confirm.' : 'Invitation sent.'); b.textContent = 'Invited'; } catch (x) { b.disabled = false; refused(x); } })); } };
  },

  // R26 owner import and the person's remove link (no sign-in). Both screens load only when opened.
  '/import': async () => { if (!store.session()) return redirect('#/signin'); return (await import('./import-ui.js')).importView(importCtx()); },
  '/remove': async (ref) => (await import('./import-ui.js')).removeView(ref, importCtx()),
  // R26 claim: the person a post was added for confirms (or refuses) it here after signing in. Nothing moves before that.
  '/claim': async () => { if (!store.session()) return redirect('#/signin'); return (await import('./claim-ui.js')).claimView(importCtx()); },
  // R28 update emails: the member's setting and the stop link (no sign-in).
  '/emails': async () => { if (!store.session()) return redirect('#/signin'); return (await import('./updates-ui.js')).settingsView(importCtx()); },
  '/stop-email': async (ref) => (await import('./updates-ui.js')).stopView(ref, importCtx()),

  '/signin': () => { const on = signinMethods(); const pk = pkOn(); const only = on.length === 1 && !pk;
    const sections = [];
    if (pk) sections.push('<div><button class="btn" type="button" id="pk" aria-describedby="pk-hint">Use passkey</button><p class="muted" id="pk-hint">Uses your fingerprint, face or screen lock.</p></div>');
    if (on.includes('google')) sections.push(`<button class="btn${pk ? ' secondary' : ''}" type="button" id="g">Use Google</button>`);
    if (on.includes('phone')) sections.push(`<div id="phone">
        <label for="tel">Phone number</label><input id="tel" type="tel" autocomplete="tel" inputmode="tel" placeholder="98765 43210">
        <button class="btn secondary" type="button" id="sendcode">Send code</button>
        <div id="codebox" hidden>
          <label for="code">6-digit code</label><input id="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6">
          <label for="pname">Name <span class="hint">(optional, shown on your posts and applications)</span></label><input id="pname" autocomplete="name">
          <button class="btn" type="button" id="verify">Verify</button>
        </div>
        <div id="recaptcha-box"></div>
      </div>`);
    if (on.includes('email')) sections.push(`<form id="f" novalidate>
        <label for="email">Email</label><input id="email" type="email" autocomplete="email" required>
        <label for="name">Name <span class="hint">(optional, shown on your posts and applications)</span></label><input id="name" autocomplete="name">
        <button class="btn${only ? '' : ' secondary'}" type="submit">Send link</button>
      </form>`);
    const demo = store.mode === 'demo' ? `Demo mode: no password.${on.includes('phone') ? ' Phone code is 123456.' : ''}` : 'No password needed. We never post anything.';
    const lost = pk ? ' Lost your device? Send yourself a sign-in link.' : '';
    return { title: 'Sign in or sign up', html: `
    <h1 id="h">Sign in or sign up</h1>
    <div class="card signin" id="si">
      <p id="err" class="error" role="alert">${esc(linkMsg)}</p><p id="msg" role="status"></p>
      ${sections.join('\n      <p class="or" aria-hidden="true"><span>or</span></p>\n      ')}
      <p class="muted">${demo}${lost}</p>
    </div>`,
    after() {
      const busy = (b, on) => { b.disabled = on; };
      const done = () => go('#/');
      if (pk) passkeySignInUi(done);
      $('g')?.addEventListener('click', async (ev) => { $('err').textContent = ''; busy(ev.currentTarget, true);
        try { await store.signInGoogle(); done(); } catch (x) { fail($('err'), x); busy($('g'), false); } });
      $('sendcode')?.addEventListener('click', async (ev) => { $('err').textContent = ''; const b = ev.currentTarget; busy(b, true);
        try { const r = await store.phoneStart($('tel').value); $('codebox').hidden = false; $('msg').textContent = `We sent a code to ${r.phone}.`; $('code').focus(); }
        catch (x) { fail($('err'), x); } busy(b, false); });
      $('verify')?.addEventListener('click', async (ev) => { $('err').textContent = ''; busy(ev.currentTarget, true);
        try { await store.phoneVerify({ code: $('code').value, name: $('pname').value }); done(); } catch (x) { fail($('err'), x); busy($('verify'), false); } });
      document.getElementById('f')?.addEventListener('submit', async e => { e.preventDefault(); $('err').textContent = ''; $('msg').textContent = '';
        const sb = e.target.querySelector('button[type=submit]'); if (sb?.disabled) return; if (sb) sb.disabled = true;
        try { const r = await store.signIn({ email: $('email').value, name: $('name').value, role: 'member' });
          if (r?.pending) { $('msg').textContent = `We sent a sign-in link to ${r.email}. Check your inbox and your spam folder. Open the link on this device to continue.`; $('msg').scrollIntoView({ block: 'center' }); if (sb) sb.disabled = false; return; }
          done(); }
        catch (x) { fail(document.getElementById('err'), x); if (sb) sb.disabled = false; } }); } }; },

  '/confirm': () => ({ title: 'Confirm your email', html: `
    <h1 id="h">Confirm your email</h1>
    <form class="card signin" id="f" novalidate>
      <p>You opened the link on a different browser. Enter the email you used.</p>
      <label for="email">Email</label><input id="email" type="email" autocomplete="email" required>
      <label for="name">Name <span class="hint">(optional, shown on your posts and applications)</span></label><input id="name" autocomplete="name">
      <p id="err" class="error" role="alert"></p>
      <button class="btn" type="submit">Confirm</button>
    </form>`,
    after() { document.getElementById('f').addEventListener('submit', async e => { e.preventDefault(); $('err').textContent = '';
      try { await store.completeLink({ email: $('email').value, name: $('name').value }); go('#/'); }
      catch (x) { if (store.linkNeedsEmail()) fail($('err'), new Error(store.takeLinkError())); else render(); } }); } }),

  '/post': async () => {
    const u = store.session();
    if (!u) return redirect('#/signin');
    if (await isPaused()) return { title: 'Post a job', html: `${h1('Post a job', true)}<p><a href="#/">Browse jobs</a></p>` };
    return { title: 'Post a job', html: `
      <h1 id="h">Post a job</h1>
      <form class="card" id="f" novalidate>
        <label for="t">Job title</label><input id="t" required maxlength="80">
        <label for="l">Location <span class="hint">(city, country, or Remote)</span></label><input id="l" required maxlength="80" autocomplete="off">
        ${currencyField()}
        <label for="e">Expected package <span class="hint">${pkgHint(false)}</span></label><input id="e" type="number" inputmode="numeric" min="0">
        <label for="d">Short description <span class="hint">(2 or 3 lines, up to ${LIMITS.descMax} characters)</span></label>
        <textarea id="d" maxlength="${LIMITS.descMax}" aria-describedby="count"></textarea><p id="count" class="hint">0 / ${LIMITS.descMax}</p>
        <p class="hint">For quality, descriptions cannot contain links, emails or phone numbers. Jobs stay open for ${RULES.jobDays} days.</p>
        <label for="jd">Job description file <span class="hint">(optional, PDF or Word)</span></label><input id="jd" type="file" accept=".pdf,.doc,.docx">
        <p id="err" class="error" role="alert"></p>
        <p class="card pay">Posting uses <strong>1 credit</strong>. You have <strong>${u.credits}</strong>.</p>
        <button class="btn" type="submit">Post job</button>
      </form>`,
      after() {
        const d = document.getElementById('d'); d.addEventListener('input', () => document.getElementById('count').textContent = `${d.value.length} / ${LIMITS.descMax}`);
        document.getElementById('f').addEventListener('submit', async e => { e.preventDefault(); const err = document.getElementById('err'); const sb = e.target.querySelector('button[type=submit], .btn'); if (sb?.disabled) return; if (sb) sb.disabled = true;
          try { await store.createJob({ title: $('t').value, location: $('l').value, currency: formCurrency(), expected: $('e').value, description: d.value }, $('jd').files[0]);
            say('Job posted.'); go('#/myjobs'); } catch (x) { fail(err, x); if (sb) sb.disabled = false; } }); } };
  },

  '/my': async () => {
    const u = store.session(); if (!u) return redirect('#/signin');
      const [apps, invites, off] = await Promise.all([store.myApplications(), store.myInvites(), isPaused()]);
      const applied = new Set(apps.map(a => a.jobId)); const pending = invites.filter(i => !applied.has(i.jobId));
      return { title: 'My applications', html: `${h1('My applications', off && pending.length > 0)}${pending.length ? `<h2>Invitations</h2>${pending.map(i => `<article class="card"><p>An employer invited you to apply for <strong>${esc(i.jobTitle)}</strong>.
        ${off ? '' : `<a class="btn" href="#/apply/${i.jobId}" aria-label="Apply for ${esc(i.jobTitle)}" style="display:inline-flex;align-items:center;text-decoration:none">Apply${(u.freeInvitedApps || 0) < RULES.freeInvitedApps ? ' (free)' : ' (1 credit)'}</a>`}</p></article>`).join('')}<h2>Applications</h2>` : ''}${apps.map(a => `<article class="card"><h2 style="margin:0">${esc(a.jobTitle)}</h2>
        <p>Status: ${a.expired ? heldDone(a) : heldApp(a) ? '<span class="badge">Waiting for the employer</span>' : `<span class="badge ${a.status}">${label(a.status)}</span>`}</p>${!a.expired && heldApp(a) ? heldWait(a) : ''}<p class="muted">Applied ${when(a.created)} · Updated ${when(a.updated)}</p></article>`).join('') || '<p>You have not applied to any jobs yet. <a href="#/">Browse jobs</a>.</p>'}` };
  },

  '/myjobs': async () => {
    const u = store.session(); if (!u) return redirect('#/signin');
    const jobs = await store.myJobs(); const rows = await Promise.all(jobs.map(async j => ({ j, apps: await store.applicantsFor(j.id) })));
    return { title: 'My jobs', html: `<h1 id="h">My jobs</h1>${rows.map(({ j, apps }) => {
      return `<section class="card item" aria-labelledby="j${j.id}"><h2 id="j${j.id}" class="ct">${esc(j.title)} ${j.open ? '' : '<span class="badge">Closed</span>'}</h2>${addedNote(j)}${j.unclaimed && j.ownerName ? '<p class="muted">Applications are held until the employer confirms. You cannot open them.</p>' : ''}
        <dl class="info">${fact('pin', 'Location', esc(j.location))}${fact('coin', 'Expected package', esc(pkg(j)))}${fact('calendar', 'Posted', when(j.created))}${fact('user', 'Applicants', String(apps.length))}</dl>
        ${apps.map(a => `<div class="card"><div class="row"><strong class="grow">${esc(a.applicantName)}</strong><span class="badge ${a.status}">${label(a.status)}</span></div>
          <p class="muted">${esc(a.applicant)}${a.note ? ' · ' + esc(a.note) : ''}</p>
          <div class="row"><button class="btn secondary" type="button" data-resume="${a.id}">Download resume</button>
          <label class="sr-only" for="s${a.id}">Status for ${esc(a.applicantName)}</label>
          <select data-app="${a.id}" id="s${a.id}" style="width:auto">${STATUSES.map(s => `<option value="${s}" ${s === a.status ? 'selected' : ''}>${label(s)}</option>`).join('')}</select></div></div>`).join('')}
        ${j.open ? `<button class="btn secondary" data-close="${j.id}" type="button">Close this job</button>` : ''}</section>`; }).join('') || '<p>No jobs yet. <a href="#/post">Post your first job</a>.</p>'}`,
      after() {
        $main.querySelectorAll('select[data-app]').forEach(s => s.addEventListener('change', async () => { try { await store.setStatus(s.dataset.app, s.value); say('Status updated.'); render(false); } catch (x) { say(x.message); } }));
        $main.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', async () => { await store.closeJob(b.dataset.close); say('Job closed.'); render(false); }));
        $main.querySelectorAll('[data-resume]').forEach(b => b.addEventListener('click', async () => { try { const f = await store.resumeFile(b.dataset.resume); openFile(f.url, f.name); } catch (x) { say(x.message); } })); } };
  },

  '/apply': async (jid) => {
    const u = store.session(); if (!u) return redirect('#/signin');
    const j = await store.getJob(jid); if (!j) return redirect('#/');
    if (await isPaused()) return { title: `Apply: ${j.title}`, html: `${h1(`Apply: ${esc(j.title)}`, true)}<p class="muted">${esc(j.location)} · ${esc(pkg(j))}</p><p><a href="#/">Browse jobs</a></p>` };
    const free = (u.freeInvitedApps || 0) < RULES.freeInvitedApps && (await store.myInvites()).some(i => i.jobId === jid);
    return { title: `Apply: ${j.title}`, html: `
      <h1 id="h">Apply: ${esc(j.title)}</h1><p class="muted">${esc(j.location)} · ${esc(pkg(j))}</p>
      ${j.unclaimed ? `<div class="facts" id="held">${addedNote(j)}<p>We have only an email address for this employer and have not checked who they are. We hold your application until they confirm. If they have not within 10 days, we delete your resume${free ? '. This application is free, so there is no credit to return' : ' and your 1 credit goes back to your wallet'}. If we remove the post first, the same happens at once.</p></div>` : ''}
      <form class="card" id="f" novalidate>
        <label for="r">Resume <span class="hint">(PDF or Word, up to ${Math.round(LIMITS.fileMaxBytes / 1024)} KB in this demo)</span></label><input id="r" type="file" accept=".pdf,.doc,.docx" required>
        <label for="n">Short note <span class="hint">(optional, up to 200 characters)</span></label><input id="n" maxlength="200">
        <p id="err" class="error" role="alert"></p>
        <p class="card pay">${free ? `This is an invited application: <strong>free</strong> (${RULES.freeInvitedApps - (u.freeInvitedApps || 0)} free left).` : `Applying uses <strong>1 credit</strong>. You have <strong>${u.credits}</strong>.`}</p>
        <button class="btn" type="submit">Submit application</button>
      </form>`,
      after() { 
      document.getElementById('f').addEventListener('submit', async e => { e.preventDefault(); const sb = e.target.querySelector('.btn'); if (sb?.disabled) return; if (sb) sb.disabled = true;
        try { await store.apply(jid, $('r').files[0], $('n').value); say('Application submitted.'); go('#/my'); } catch (x) { if (sb) sb.disabled = false; fail(document.getElementById('err'), x); } }); } };
  },

  '/wallet': async () => {
    const u = store.session(); if (!u) return redirect('#/signin');
    let rows = []; try { rows = await store.history(); } catch { rows = null; }
    const paused = await isPaused();
    const info = store.paymentInfo ? await store.paymentInfo().catch(() => ({ open: true })) : { open: true }; // the server says whether a provider is switched on
    const closed = info.open === false;
    const orderId = (/[?&]order=([A-Za-z0-9_-]{3,45})/.exec(location.hash) || [])[1] || '';
    const intl = multiCurrency(); const cur = viewerCurrency(); const tz = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { return ''; } })();
    const payCur = !intl ? 'INR' : walletPay || ((cur === 'INR' || /^Asia\/(Calcutta|Kolkata)$/.test(tz)) ? 'INR' : 'USD'); const packs = packsFor(payCur);
    const top = intl ? `<p>You have <strong class="credit">${u.credits}</strong> credit${u.credits === 1 ? '' : 's'}. Each job post, application or "looking for work" post uses 1 credit.</p>
      <label for="pay">Pay in</label>
      <select id="pay" style="width:auto"><option value="INR" ${payCur === 'INR' ? 'selected' : ''}>INR: UPI, cards, netbanking</option><option value="USD" ${payCur === 'USD' ? 'selected' : ''}>USD: international cards</option></select>
      <p class="muted">${cur === payCur ? '' : `About ${money(packs[0].price, cur)} for ${packs[0].credits} credits in ${cur}; your bank converts it. `}UPI works with INR only.</p>`
      : `<p>You have <strong class="credit">${u.credits}</strong> credit${u.credits === 1 ? '' : 's'}.</p>
      <p>1 credit costs ${money(packs[0].price / packs[0].credits, 'INR')}. Prices are in Indian rupees (INR).</p>
      <p class="muted">Each post or application uses 1 credit.</p>`;
    return { title: 'Credits', html: `
      ${h1('Credits', paused)}${top}
      ${orderId ? '<div class="facts" id="pay-check" role="status"><p>Checking your payment.</p></div>' : ''}
      ${paused ? '' : closed ? '<h2>Buy credits</h2><p id="not-open">Payments are not open yet. Your credits are safe.</p>' : `<h2>Buy credits</h2>
      <div class="grid two">${packs.map((k, i) => `<div class="card"><h3>${k.credits} credit${k.credits === 1 ? '' : 's'}</h3><p>${money(k.price, payCur)} ${k.credits > 1 ? `<span class="muted">(${money(k.price / k.credits, payCur)} each)</span>` : ''}</p>
        <button class="btn" data-pack="${i}" type="button">Pay ${money(k.price, payCur)}</button></div>`).join('')}</div>
      ${intl ? '' : '<p class="muted">Pay with UPI, cards or netbanking.</p>'}`}
      <h2 id="hh">History</h2>
      ${rows === null ? '<p role="alert">Could not load your history. Try again later.</p>' : !rows.length ? '<p class="muted">Nothing yet. Buy credits or post to get started.</p>' : `<ul class="history" aria-labelledby="hh">${rows.map(r => `<li>
        <div class="h-main"><strong>${esc(r.title)}</strong>${r.detail ? `<span class="muted">${esc(r.detail)}</span>` : ''}<span class="muted">${esc(new Date(r.at).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }))}</span></div>
        <div class="h-side"><span class="h-amt">${r.credits > 0 ? '+' + r.credits : r.credits < 0 ? '\u2212' + Math.abs(r.credits) : '0'} credit${Math.abs(r.credits) === 1 ? '' : 's'}</span><span class="chip st-${esc(r.status.toLowerCase().replace(/ /g, '-'))}">${esc(r.status)}</span></div></li>`).join('')}</ul>`}
      <p class="muted">${store.canTestPay || info.sandbox ? 'Test mode: no real payment is taken. ' : ''}Payments use Razorpay.</p>`,
      after() {
        if (orderId) trackOrder(orderId, renderToken);
        $('pay')?.addEventListener('change', e => { walletPay = e.target.value; render(false); });
        $main.querySelectorAll('[data-pack]').forEach(b => b.addEventListener('click', async () => {
          const all = [...$main.querySelectorAll('[data-pack]')]; if (all.some(x => x.disabled)) return;
          all.forEach(x => (x.disabled = true)); $main.setAttribute('aria-busy', 'true');
          try { if (store.canTestPay) await store.testCheckout(packs[b.dataset.pack].credits); else { say('Waiting for payment. This can take a moment.'); const r = await store.checkout(payCur, Number(b.dataset.pack)); if (r && r.redirecting) return; } // a redirect leaves the page; the buttons stay off
            say('Credits added.'); await render(false); }
          catch (x) { all.forEach(y => (y.disabled = false)); refused(x); }
          finally { $main.removeAttribute('aria-busy'); } })); } };
  },
};

// After a redirect checkout: poll our server (not the provider) until the webhook has credited, then say so. Gives up politely.
const ORDER_POLLS = 20, ORDER_POLL_MS = 3000;
async function trackOrder(id, token) {
  const show = t => { const el = document.querySelector('#pay-check p'); if (el) el.textContent = t; };
  const leave = () => history.replaceState(null, '', location.pathname + location.search + '#/wallet');
  for (let i = 0; i < ORDER_POLLS; i++) {
    if (token !== renderToken) return; // the person moved on
    let state; try { state = await store.orderStatus(id); } catch { return show('We could not check your payment just now. Refresh this page shortly.'); }
    if (token !== renderToken) return;
    if (state === 'credited') { leave(); say('Credits added.'); return render(false); }
    if (state === 'not-completed') return show('This payment was not completed. If money left your account, contact us with your payment reference.');
    await new Promise(r => setTimeout(r, ORDER_POLL_MS));
  }
  if (token === renderToken) show('We have not seen the payment yet. If you paid, credits can take a minute to appear; refresh this page shortly.');
}

const legalView = p => ({ title: p.title, html: `<h1 id="h">${esc(p.title)}</h1><p class="muted">Last updated ${esc(UPDATED)}</p>${p.sections.map(s => `<section><h2>${esc(s.heading)}</h2>${s.body.map(t => `<p>${esc(t)}</p>`).join('')}</section>`).join('')}` });
for (const p of Object.values(LEGAL)) views['/' + p.path] = () => legalView(p);

function redirect(h) { location.hash = h; return null; }

// R26: a signed-in person with posts added for their verified address is told once per screen, never forced anywhere. One call per page load (cached by the store).
async function claimNote(token, key) {
  if (key === '/claim' || !store.session() || !store.myImports) return;
  const rows = await Promise.resolve(store.myImports()).catch(() => []);
  if (!rows || !rows.length || token !== renderToken || $('claim-note')) return;
  const n = rows.length; const h = $main.querySelector('h1');
  const html = `<div class="facts" id="claim-note"><p>SerioHire added ${n === 1 ? 'a post' : n + ' posts'} for your email address. <a href="#/claim">Review ${n === 1 ? 'it' : 'them'}</a></p></div>`;
  if (h) h.insertAdjacentHTML('afterend', html); else $main.insertAdjacentHTML('afterbegin', html);
}

// A failed load must never leave a blank page: say what happened and give a way out.
function showError() {
  $main.innerHTML = `<h1 id="h">Something went wrong</h1><p role="alert">We could not load this page. Check your connection and try again.</p><p><button class="btn" id="retry" type="button">Try again</button> <a href="#/">Go to jobs</a></p>`;
  document.getElementById('retry').addEventListener('click', () => render());
  const h = document.getElementById('h'); h.tabIndex = -1; h.focus();
}
let renderToken = 0, linkMsg = '', walletPay = '', focusCount = false;
async function render(moveFocus = true) {
  const token = ++renderToken; condAbort?.abort(); condAbort = null;
  const raw = (location.hash || '#/').slice(1); const path = raw.split('?')[0];
  const [, a, b] = path.split('/'); let key = '/' + (a || '');
  if (store.linkNeedsEmail?.()) key = '/confirm'; else if (store.takeLinkError && (linkMsg = store.takeLinkError())) key = '/signin';
  let v;
  try { await store.refresh(); v = await (views[key] || views['/'])(b); }
  catch (e) { console.error(e); if (token !== renderToken) return; showError(); return; }
  if (!v || token !== renderToken) return; // a newer navigation won
  $main.classList.remove('enter'); void $main.offsetWidth; $main.classList.add('enter');
  $main.innerHTML = v.html; document.title = `${v.title} · SerioHire`;
  renderNav(); v.after?.(); claimNote(token, key);
  showNews(store, key, $main); // R28: "new" counts; never awaited, so the page does not wait for it
  const cnt = focusCount && document.getElementById('count'); focusCount = false;
  if (cnt && moveFocus) { cnt.focus(); window.scrollTo(0, 0); } else if (moveFocus) { const h = document.getElementById('h'); if (h) { h.tabIndex = -1; h.focus(); } window.scrollTo(0, 0); }
}
addEventListener('hashchange', () => render());
try { await store.init(); } catch (e) { console.error(e); } // a bad or expired sign-in link must not stop the app
render();
