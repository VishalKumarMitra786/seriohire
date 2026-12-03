import { store, STATUSES, LIMITS, RULES } from './data.js';
import { packsFor, money } from './pricing.js';
import { LEGAL, UPDATED } from './legal.js';
import { ALL_CURRENCIES, viewerCurrency, setViewerCurrency, convert } from './currency.js';

const $main = document.getElementById('main');
const $nav = document.getElementById('nav-list');
const $live = document.getElementById('live');

const $ = id => document.getElementById(id);
const esc = (s = '') => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const when = t => new Date(t).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
const label = s => s[0].toUpperCase() + s.slice(1);
// Show packages in the visitor's currency (INR in India); if the job was listed in another currency, show the original too.
const pkg = j => { const v = viewerCurrency(); const orig = money(j.expected, j.currency);
  if (v === j.currency) return orig;
  return `≈ ${money(convert(j.expected, j.currency, v), v, { approx: true })} (listed as ${orig})`; };

// Decorative inline icons (aria-hidden); the text next to them carries the meaning.
const ICONS = {
  pin: '<path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
  cash: '<rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6.5 9.5v.01M17.5 14.5v.01"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  briefcase: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M3 13h18"/>',
  person: '<circle cx="12" cy="8" r="3.5"/><path d="M5 20c0-3.6 3.1-6 7-6s7 2.4 7 6"/>',
  code: '<path d="M9 8l-4 4 4 4M15 8l4 4-4 4"/>',
  phone: '<rect x="7" y="3" width="10" height="18" rx="2"/><path d="M11 18h2"/>',
  card: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18M7 15h3"/>',
  bank: '<path d="M3 10l9-6 9 6M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20h18"/>',
  wallet: '<path d="M4 7a2 2 0 0 1 2-2h11v3"/><rect x="4" y="7" width="16" height="12" rx="2"/><path d="M16 13h.01"/>',
};
const ico = n => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${ICONS[n]}</svg>`;
const chip = (icon, label, text) => `<li class="chip">${ico(icon)}<span><span class="sr-only">${label}: </span>${esc(text)}</span></li>`;
const isRemote = l => /\bremote\b/i.test(l || '');
const ART = `<svg class="art" viewBox="0 0 400 320" aria-hidden="true" focusable="false"><rect width="400" height="320" fill="var(--art-1)"/><circle cx="262" cy="118" r="54" fill="var(--art-sun)"/><path d="M0 214 Q90 150 190 196 T400 168 V320 H0Z" fill="var(--art-2)"/><path d="M0 252 Q110 196 220 240 T400 220 V320 H0Z" fill="var(--art-3)"/><path d="M0 290 Q130 250 250 280 T400 268 V320 H0Z" fill="var(--art-4)"/><path d="M104 214 Q180 150 296 206" fill="none" stroke="var(--art-4)" stroke-width="3" stroke-dasharray="2 9" stroke-linecap="round"/><g fill="var(--art-4)"><circle cx="104" cy="184" r="12"/><path d="M84 224a20 20 0 0 1 40 0z"/></g><g fill="var(--art-sun)" stroke="var(--art-4)" stroke-width="3"><circle cx="296" cy="176" r="12"/><path d="M276 216a20 20 0 0 1 40 0z"/></g><circle cx="60" cy="70" r="5" fill="var(--art-3)" opacity=".5"/><circle cx="342" cy="58" r="7" fill="var(--art-3)" opacity=".5"/><circle cx="150" cy="44" r="4" fill="var(--art-3)" opacity=".5"/></svg>`;

function say(msg) { $live.textContent = ''; setTimeout(() => ($live.textContent = msg), 30); }
function fail(el, e) { el.textContent = e.message === 'NO_CREDITS' ? '' : e.message; if (e.message === 'NO_CREDITS') el.innerHTML = 'You are out of credits. <a href="#/wallet">Add credits</a> to continue.'; }
function openFile(url, name) {
  if (url.startsWith('data:')) { const a = document.createElement('a'); a.href = url; a.download = name || 'file'; document.body.append(a); a.click(); a.remove(); }
  else window.open(url, '_blank', 'noopener');
}
function fileLink(f, text) { return f ? `<a href="${f.data}" download="${esc(f.name)}">${esc(text)} (${esc(f.name)})</a>` : ''; }

function renderNav() {
  const u = store.session(); const route = location.hash || '#/';
  const link = (href, text) => `<li><a href="${href}" ${route.split('?')[0] === href ? 'aria-current="page"' : ''}>${text}</a></li>`;
  $nav.innerHTML = link('#/', 'Jobs') +
    (u ? link('#/post', 'Post job') + link('#/talent', 'Find people') + link('#/looking', 'Post skills') + link('#/myjobs', 'My jobs') + link('#/my', 'Applications') +
      link('#/wallet', `Credits: <span class="credit">&nbsp;${u.credits}</span>`) + `<li><button id="out" type="button">Sign out (${esc(u.name)})</button></li>`
      : link('#/signin', 'Sign in / Sign up'));
  $nav.insertAdjacentHTML('beforeend', `<li><label class="sr-only" for="vc">Display currency</label><select id="vc" style="width:auto;min-height:44px">${ALL_CURRENCIES.map(c => `<option ${c === viewerCurrency() ? 'selected' : ''}>${c}</option>`).join('')}</select></li>`);
  document.getElementById('vc').addEventListener('change', e => { setViewerCurrency(e.target.value); render(false); });
  document.getElementById('out')?.addEventListener('click', async () => { await store.signOut(); location.hash = '#/'; render(); });
}

const views = {
  '/': async () => {
    const q = new URLSearchParams(location.hash.split('?')[1] || '');
    const jobs = await store.listJobs({ q: q.get('q') || '', location: q.get('loc') || '' });
    const u = store.session(); const filtered = !!(q.get('q') || q.get('loc'));
        const actions = !u ? `<a class="btn" href="#/signin">Sign up</a><a class="btn secondary" href="#/" id="to-jobs">Browse jobs</a>` : `<a class="btn" href="#/post">Post job</a><a class="btn secondary" href="#/looking">Post skills</a>`;
    const heroHtml = filtered ? '<h1 id="h">Open jobs</h1>' : `
      <section class="hero" aria-labelledby="h">
        <div>
          <h1 id="h">Hire or get hired. <mark>Seriously.</mark></h1>
          <p class="lead">Find a job or find people.</p>
          <div class="actions">${actions}</div>
          <p class="fine">1 credit per post or application.</p>
        </div>
        ${ART}
      </section>
      <section class="band" aria-labelledby="how"><h2 id="how">How it works</h2>
        <ol class="steps"><li><strong>Pick your side</strong></li><li><strong>Post a job or your skills</strong></li><li><strong>Connect and track</strong></li></ol></section>
      <section class="band soft" aria-labelledby="why"><h2 id="why">Why a credit?</h2>
        <p>A small fee keeps fake and spam posts out. <a href="#/refunds">Refund policy</a></p></section>
      <h2 id="open-jobs" tabindex="-1">Open jobs</h2>`;
    return { title: filtered ? 'Open jobs' : 'Hire or get hired. Seriously.', html: `
      ${heroHtml}
      <form class="card searchbar" role="search" aria-label="Filter jobs" id="filter">
        <div><label for="q">Keyword</label><input id="q" name="q" value="${esc(q.get('q') || '')}"></div>
        <div><label for="loc">Location</label><input id="loc" name="loc" value="${esc(q.get('loc') || '')}"></div>
        <div><button class="btn" id="go" type="submit">Search</button></div>
      </form>
      <p class="muted" aria-live="polite">${jobs.length} job${jobs.length === 1 ? '' : 's'} found</p>
      ${jobs.map(j => `<article class="card post"><div class="post-head"><span class="mark" aria-hidden="true">${ico('briefcase')}</span>
        <div><h2 class="post-title">${esc(j.title)}</h2>${isRemote(j.location) ? '<ul class="tags"><li class="tag plain">Remote</li></ul>' : ''}</div></div>
        <ul class="chips">${chip('pin', 'Location', j.location)}${j.expected ? chip('cash', 'Expected package', pkg(j)) : ''}${chip('clock', 'Posted', when(j.created))}</ul>
        <p class="desc">${esc(j.description)}</p>
        <div class="actions">${u ? `<a class="btn" href="#/apply/${j.id}" aria-label="Apply for ${esc(j.title)}">Apply</a><button class="btn secondary" type="button" data-report="${j.id}" aria-label="Report ${esc(j.title)}">Report</button>` : `<a class="btn" href="#/signin" aria-label="Sign in to apply for ${esc(j.title)}">Sign in</a>`}${fileLink(j.jd, 'Download job description')}</div></article>`).join('') || '<p>No jobs match yet.</p>'}`,
      after() { document.getElementById('to-jobs')?.addEventListener('click', e => { e.preventDefault(); const t = document.getElementById('open-jobs'); t.scrollIntoView({ behavior: 'auto' }); t.focus(); });
        $main.querySelectorAll('[data-report]').forEach(b => b.addEventListener('click', async () => { try { await store.reportJob(b.dataset.report); say('Thanks, the job was reported.'); render(false); } catch (x) { say(x.message); } }));
        document.getElementById('filter').addEventListener('submit', e => { e.preventDefault(); const f = new FormData(e.target); location.hash = `#/?q=${encodeURIComponent(f.get('q'))}&loc=${encodeURIComponent(f.get('loc'))}`; }); } };
  },

  '/looking': async () => {
    const u = store.session(); if (!u) return redirect('#/signin');
    const mine = await store.myTalent();
    return { title: "I'm looking for work", html: `
      <h1 id="h">I'm looking for work</h1>
      <p>Tell employers what you can do. Posters browse these posts and invite you to their jobs. Your email and phone stay private; you decide whether to apply.</p>
      <form class="card" id="f" novalidate>
        <label for="hd">Role you want</label><input id="hd" required maxlength="80">
        <label for="l">Location <span class="hint">(city, country, or Remote)</span></label><input id="l" required maxlength="80" autocomplete="off">
        <label for="sk">Skills <span class="hint">(separate with commas, up to ${RULES.skillsMax})</span></label><input id="sk" required autocomplete="off">
        <label for="cur">Currency</label><select id="cur">${ALL_CURRENCIES.map(c => `<option ${c === viewerCurrency() ? 'selected' : ''}>${c}</option>`).join('')}</select>
        <label for="e">Expected package <span class="hint">(per year, optional)</span></label><input id="e" type="number" inputmode="numeric" min="0">
        <label for="a">About you <span class="hint">(up to ${LIMITS.descMax} characters; no links, emails or phone numbers)</span></label><textarea id="a" maxlength="${LIMITS.descMax}"></textarea>
        <label style="font-weight:400"><input type="checkbox" id="lo" style="width:auto;min-height:0"> I recently lost my job. <span class="hint">Employers see this and you are shown first.</span></label>
        <p id="err" class="error" role="alert"></p>
        <p class="card pay">Posting uses <strong>1 credit</strong>. You have <strong>${u.credits}</strong>. It stays visible for ${RULES.talentDays} days.</p>
        <button class="btn" type="submit">Post</button>
      </form>
      <h2>My posts</h2>
      ${mine.map(t => `<article class="card"><h3 style="margin:0">${esc(t.headline)} ${t.open && t.expires > Date.now() ? '' : '<span class="badge">Closed</span>'}</h3>
        <p class="muted">${esc(t.location)} · ${esc((t.skills || []).join(', '))}</p>${t.open && t.expires > Date.now() ? `<button class="btn secondary" type="button" data-closet="${t.id}">Close this post</button>` : ''}</article>`).join('') || '<p>No posts yet.</p>'}`,
      after() {
        document.getElementById('f').addEventListener('submit', async e => { e.preventDefault(); const sb = e.target.querySelector('.btn'); if (sb?.disabled) return; if (sb) sb.disabled = true;
          try { await store.createTalent({ headline: $('hd').value, location: $('l').value, skills: $('sk').value, currency: $('cur').value, expected: $('e').value, about: $('a').value, laidOff: $('lo').checked });
            say('Posted. Employers can now find you.'); render(false); } catch (x) { if (sb) sb.disabled = false; fail($('err'), x); } });
        $main.querySelectorAll('[data-closet]').forEach(b => b.addEventListener('click', async () => { await store.closeTalent(b.dataset.closet); say('Post closed.'); render(false); })); } };
  },

  '/talent': async () => {
    const u = store.session(); if (!u) return redirect('#/signin');
    const q = new URLSearchParams(location.hash.split('?')[1] || '');
    const [people, jobs] = await Promise.all([store.listTalent({ q: q.get('q') || '', location: q.get('loc') || '' }), store.myJobs()]);
    const open = jobs.filter(j => j.open && (j.expires || Infinity) > Date.now());
    return { title: 'Find people', html: `
      <h1 id="h">People looking for work</h1>
      <form class="card searchbar" role="search" aria-label="Filter people" id="filter">
        <div><label for="q">Skill or role</label><input id="q" name="q" value="${esc(q.get('q') || '')}"></div>
        <div><label for="loc">Location</label><input id="loc" name="loc" value="${esc(q.get('loc') || '')}"></div>
        <div><button class="btn" id="go" type="submit">Search</button></div>
      </form>
      <p class="muted" aria-live="polite">${people.length} ${people.length === 1 ? 'person' : 'people'} found</p>
      ${people.map(t => `<article class="card post"><div class="post-head"><span class="mark" aria-hidden="true">${ico('person')}</span>
        <div><h2 class="post-title">${esc(t.headline)}</h2>${t.laidOff || isRemote(t.location) ? `<ul class="tags">${t.laidOff ? '<li class="tag">Recently lost job</li>' : ''}${isRemote(t.location) ? '<li class="tag plain">Remote</li>' : ''}</ul>` : ''}</div></div>
        <ul class="chips">${chip('person', 'Name', t.ownerName)}${chip('pin', 'Location', t.location)}${(t.skills || []).length ? chip('code', 'Skills', t.skills.join(', ')) : ''}${t.expected ? chip('cash', 'Expected package', money(t.expected, t.currency)) : ''}</ul>
        ${t.about ? `<p class="desc">${esc(t.about)}</p>` : ''}
        ${open.length ? `<div class="actions invite"><label class="sr-only" for="j${t.id}">Job to invite ${esc(t.ownerName)} to</label>
          <select id="j${t.id}">${open.map(j => `<option value="${j.id}">${esc(j.title)}</option>`).join('')}</select>
          <button class="btn" type="button" data-invite="${t.id}" aria-label="Invite ${esc(t.ownerName)} to apply">Invite</button></div>` : '<p class="muted"><a href="#/post">Post a job</a> to invite people.</p>'}</article>`).join('') || '<p>No one matches yet.</p>'}`,
      after() {
        document.getElementById('filter').addEventListener('submit', e => { e.preventDefault(); const f = new FormData(e.target); location.hash = `#/talent?q=${encodeURIComponent(f.get('q'))}&loc=${encodeURIComponent(f.get('loc'))}`; });
        $main.querySelectorAll('[data-invite]').forEach(b => b.addEventListener('click', async () => { if (b.disabled) return; b.disabled = true;
          try { await store.invite(b.dataset.invite, $('j' + b.dataset.invite).value); say('Invitation sent.'); b.textContent = 'Invited'; } catch (x) { b.disabled = false; say(x.message); } })); } };
  },

  '/signin': () => ({ title: 'Sign in or sign up', html: `
    <h1 id="h">Sign in or sign up</h1>
    <form class="card" id="f" novalidate>
      <label for="email">Email</label><input id="email" type="email" autocomplete="email" required>
      <label for="name">Name <span class="hint">(new accounts only)</span></label><input id="name" autocomplete="name">
      <p id="err" class="error" role="alert">${esc(linkMsg)}</p><p id="msg" role="status"></p>
      <button class="btn" type="submit">Continue</button>
      <p class="muted">${store.mode === 'demo' ? 'Demo mode: no password.' : 'We email you a sign-in link. No password needed.'}</p>
    </form>`,
    after() { document.getElementById('f').addEventListener('submit', async e => { e.preventDefault(); $('err').textContent = '';
      try { const r = await store.signIn({ email: $('email').value, name: $('name').value, role: 'member' });
        if (r?.pending) { $('msg').textContent = `We sent a sign-in link to ${r.email}. Open it on this device to continue.`; return; }
        location.hash = '#/'; render(); }
      catch (x) { fail(document.getElementById('err'), x); } }); } }),

  '/confirm': () => ({ title: 'Confirm your email', html: `
    <h1 id="h">Confirm your email</h1>
    <form class="card" id="f" novalidate>
      <p>You opened the link on a different browser. Enter the email you used.</p>
      <label for="email">Email</label><input id="email" type="email" autocomplete="email" required>
      <label for="name">Name <span class="hint">(new accounts only)</span></label><input id="name" autocomplete="name">
      <p id="err" class="error" role="alert"></p>
      <button class="btn" type="submit">Confirm</button>
    </form>`,
    after() { document.getElementById('f').addEventListener('submit', async e => { e.preventDefault(); $('err').textContent = '';
      try { await store.completeLink({ email: $('email').value, name: $('name').value }); location.hash = '#/'; render(); }
      catch (x) { if (store.linkNeedsEmail()) fail($('err'), new Error(store.takeLinkError())); else render(); } }); } }),

  '/post': () => {
    const u = store.session();
    if (!u) return redirect('#/signin');
    return { title: 'Post a job', html: `
      <h1 id="h">Post a job</h1>
      <form class="card" id="f" novalidate>
        <label for="t">Job title</label><input id="t" required maxlength="80">
        <label for="l">Location <span class="hint">(city, country, or Remote)</span></label><input id="l" required maxlength="80" autocomplete="off">
        <label for="cur">Currency</label><select id="cur">${ALL_CURRENCIES.map(c => `<option ${c === viewerCurrency() ? 'selected' : ''}>${c}</option>`).join('')}</select>
        <label for="e">Expected package <span class="hint">(per year)</span></label><input id="e" type="number" inputmode="numeric" min="0">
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
          try { await store.createJob({ title: $('t').value, location: $('l').value, currency: $('cur').value, expected: $('e').value, description: d.value }, $('jd').files[0]);
            say('Job posted.'); location.hash = '#/myjobs'; render(); } catch (x) { fail(err, x); if (sb) sb.disabled = false; } }); } };
  },

  '/my': async () => {
    const u = store.session(); if (!u) return redirect('#/signin');
      const [apps, invites] = await Promise.all([store.myApplications(), store.myInvites()]);
      const applied = new Set(apps.map(a => a.jobId)); const pending = invites.filter(i => !applied.has(i.jobId));
      return { title: 'My applications', html: `<h1 id="h">My applications</h1>${pending.length ? `<h2>Invitations</h2>${pending.map(i => `<article class="card"><p>An employer invited you to apply for <strong>${esc(i.jobTitle)}</strong>.
        <a class="btn" href="#/apply/${i.jobId}" aria-label="Apply for ${esc(i.jobTitle)}" style="display:inline-flex;align-items:center;text-decoration:none">Apply${(u.freeInvitedApps || 0) < RULES.freeInvitedApps ? ' (free)' : ' (1 credit)'}</a></p></article>`).join('')}<h2>Applications</h2>` : ''}${apps.map(a => `<article class="card"><h2 style="margin:0">${esc(a.jobTitle)}</h2>
        <p>Status: <span class="badge ${a.status}">${label(a.status)}</span></p><p class="muted">Applied ${when(a.created)} · Updated ${when(a.updated)}</p></article>`).join('') || '<p>You have not applied to any jobs yet. <a href="#/">Browse jobs</a>.</p>'}` };
  },

  '/myjobs': async () => {
    const u = store.session(); if (!u) return redirect('#/signin');
    const jobs = await store.myJobs(); const rows = await Promise.all(jobs.map(async j => ({ j, apps: await store.applicantsFor(j.id) })));
    return { title: 'My jobs', html: `<h1 id="h">My jobs</h1>${rows.map(({ j, apps }) => {
      return `<section class="card" aria-labelledby="j${j.id}"><h2 id="j${j.id}" style="margin:0">${esc(j.title)} ${j.open ? '' : '<span class="badge">Closed</span>'}</h2>
        <p class="muted">${esc(j.location)} · ${esc(pkg(j))} · ${apps.length} applicant${apps.length === 1 ? '' : 's'}</p>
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
    const free = (u.freeInvitedApps || 0) < RULES.freeInvitedApps && (await store.myInvites()).some(i => i.jobId === jid);
    return { title: `Apply: ${j.title}`, html: `
      <h1 id="h">Apply: ${esc(j.title)}</h1><p class="muted">${esc(j.location)} · ${esc(pkg(j))}</p>
      <form class="card" id="f" novalidate>
        <label for="r">Resume <span class="hint">(PDF or Word, up to ${Math.round(LIMITS.fileMaxBytes / 1024)} KB in this demo)</span></label><input id="r" type="file" accept=".pdf,.doc,.docx" required>
        <label for="n">Short note <span class="hint">(optional, up to 200 characters)</span></label><input id="n" maxlength="200">
        <p id="err" class="error" role="alert"></p>
        <p class="card pay">${free ? `This is an invited application: <strong>free</strong> (${RULES.freeInvitedApps - (u.freeInvitedApps || 0)} free left).` : `Applying uses <strong>1 credit</strong>. You have <strong>${u.credits}</strong>.`}</p>
        <button class="btn" type="submit">Submit application</button>
      </form>`,
      after() { 
      document.getElementById('f').addEventListener('submit', async e => { e.preventDefault(); const sb = e.target.querySelector('.btn'); if (sb?.disabled) return; if (sb) sb.disabled = true;
        try { await store.apply(jid, $('r').files[0], $('n').value); say('Application submitted.'); location.hash = '#/my'; render(); } catch (x) { if (sb) sb.disabled = false; fail(document.getElementById('err'), x); } }); } };
  },

  '/wallet': () => {
    const u = store.session(); if (!u) return redirect('#/signin');
    const cur = viewerCurrency(); const payCur = cur === 'INR' ? 'INR' : 'USD'; const packs = packsFor(payCur);
    return { title: 'Credits', html: `
      <h1 id="h">Credits</h1><p>You have <strong class="credit">${u.credits}</strong> credit${u.credits === 1 ? '' : 's'}. Each job post, application or "looking for work" post uses 1 credit.</p>
      <p class="muted">You pay in <strong>${payCur}</strong>${cur === payCur ? '' : ` (about ${money(packs[0].price, cur)} for ${packs[0].credits} credits in ${cur}; your bank converts it)`}.</p>
      <h2>Buy credits</h2>
      ${payCur === 'INR' ? `<ul class="methods" aria-label="Payment methods"><li class="method first">${ico('phone')}UPI <span class="first-note">fastest</span></li><li class="method">${ico('card')}Cards</li><li class="method">${ico('bank')}Netbanking</li></ul>`
        : `<ul class="methods" aria-label="Payment methods"><li class="method">${ico('card')}Cards</li></ul>`}
      <div class="grid two">${packs.map((k, i) => `<div class="card pack"><h3>${k.credits} credit${k.credits === 1 ? '' : 's'}</h3><p class="price">${money(k.price, payCur)}</p><p class="muted">${money(k.price / k.credits, payCur)} each</p>
        <button class="btn" data-pack="${i}" type="button">Pay ${money(k.price, payCur)}${payCur === 'INR' ? ' with UPI or card' : ''}</button></div>`).join('')}</div>
      <p class="muted">${store.canTestPay ? 'Test mode: no real payment is taken. ' : ''}Secure payment by Razorpay.${payCur === 'INR' ? ' Pay with any UPI app, a card or netbanking.' : ' International cards are accepted.'}</p>`,
      after() {
        $main.querySelectorAll('[data-pack]').forEach(b => b.addEventListener('click', async () => {
          const all = [...$main.querySelectorAll('[data-pack]')]; if (all.some(x => x.disabled)) return;
          all.forEach(x => (x.disabled = true)); $main.setAttribute('aria-busy', 'true');
          try { if (store.canTestPay) await store.testCheckout(packs[b.dataset.pack].credits); else { say('Waiting for payment. This can take a moment.'); await store.checkout(payCur, Number(b.dataset.pack)); }
            say('Credits added.'); await render(false); }
          catch (x) { say(x.message); all.forEach(y => (y.disabled = false)); }
          finally { $main.removeAttribute('aria-busy'); } })); } };
  },
};

const legalView = p => ({ title: p.title, html: `<h1 id="h">${esc(p.title)}</h1><p class="muted">Last updated ${esc(UPDATED)}</p>${p.sections.map(s => `<section><h2>${esc(s.heading)}</h2>${s.body.map(t => `<p>${esc(t)}</p>`).join('')}</section>`).join('')}` });
for (const p of Object.values(LEGAL)) views['/' + p.path] = () => legalView(p);

function redirect(h) { location.hash = h; return null; }

// A failed load must never leave a blank page: say what happened and give a way out.
function showError() {
  $main.innerHTML = `<h1 id="h">Something went wrong</h1><p role="alert">We could not load this page. Check your connection and try again.</p><p><button class="btn" id="retry" type="button">Try again</button> <a href="#/">Go to jobs</a></p>`;
  document.getElementById('retry').addEventListener('click', () => render());
  const h = document.getElementById('h'); h.tabIndex = -1; h.focus();
}
let renderToken = 0, linkMsg = '';
async function render(moveFocus = true) {
  const token = ++renderToken;
  const raw = (location.hash || '#/').slice(1); const path = raw.split('?')[0];
  const [, a, b] = path.split('/'); let key = '/' + (a || '');
  if (store.linkNeedsEmail?.()) key = '/confirm'; else if (store.takeLinkError && (linkMsg = store.takeLinkError())) key = '/signin';
  let v;
  try { await store.refresh(); v = await (views[key] || views['/'])(b); }
  catch (e) { console.error(e); if (token !== renderToken) return; showError(); return; }
  if (!v || token !== renderToken) return; // a newer navigation won
  $main.classList.remove('enter'); void $main.offsetWidth; $main.classList.add('enter');
  $main.innerHTML = v.html; document.title = `${v.title} · SerioHire`;
  renderNav(); v.after?.();
  if (moveFocus) { const h = document.getElementById('h'); if (h) { h.tabIndex = -1; h.focus(); } window.scrollTo(0, 0); }
}
addEventListener('hashchange', () => render());
try { await store.init(); } catch (e) { console.error(e); } // a bad or expired sign-in link must not stop the app
render();
