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
const pkg = j => { const v = viewerCurrency(); const orig = `${money(j.current, j.currency)} → ${money(j.expected, j.currency)}`;
  if (v === j.currency) return orig;
  const a = money(convert(j.current, j.currency, v), v, { approx: true }), b = money(convert(j.expected, j.currency, v), v, { approx: true });
  return `≈ ${a} → ${b} (listed as ${orig})`; };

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
    (u ? (u.role === 'poster' ? link('#/post', 'Post a job') + link('#/talent', 'Find people') : link('#/looking', "I'm looking for work")) + link('#/my', u.role === 'poster' ? 'My jobs' : 'My applications') +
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
    const cta = !u ? ['#/signin', 'Sign up and post your skills'] : u.role === 'poster' ? ['#/talent', 'Find people looking for work'] : ['#/looking', "Post that you're looking for work"];
    const heroHtml = filtered ? '<h1 id="h">Open jobs</h1>' : `
      <section class="hero" aria-labelledby="h">
        <div>
          <h1 id="h">Lost your job? Be seen first.</h1>
          <p class="lead">SerioHire is a job board for people who need work now. Post your skills, employers find you and invite you, and applying to an invitation is free.</p>
          <div class="actions"><a class="btn" href="${cta[0]}">${cta[1]}</a><a class="btn secondary" href="#/" id="to-jobs">Browse open jobs</a></div>
          <p class="fine">Posting and applying cost 1 credit each. Your email and phone stay private until you apply.</p>
        </div>
        <svg class="art" viewBox="0 0 480 360" role="img" aria-label="Illustration: sunrise over a hill, with a path leading to a lit doorway."><rect class="sky" width="480" height="360"/><circle class="sun" cx="330" cy="170" r="70"/>
          <path class="far" d="M0 230 Q90 170 190 215 T380 200 T480 215 V360 H0Z"/><path class="near" d="M0 275 Q120 215 240 262 T480 250 V360 H0Z"/>
          <path class="path" d="M150 360 Q226 318 253 282 L271 282 Q300 318 372 360Z"/>
          <ellipse class="glow" cx="262" cy="282" rx="34" ry="7" opacity=".6"/><path class="door" d="M249 282 V258 a13 13 0 0 1 26 0 V282Z"/><path class="glow" d="M255 282 V260 a7 7 0 0 1 14 0 V282Z"/></svg>
      </section>
      <section class="band" aria-labelledby="how"><h2 id="how">How it works if you lost your job</h2>
        <ol class="steps"><li><strong>Post your skills</strong>Tell employers the role you want and what you can do. If you lost your job recently, say so: you are shown first.</li>
          <li><strong>Employers invite you</strong>Posters search by skill and place, then invite you to a job. Your first 2 invited applications are free.</li>
          <li><strong>Apply and follow up</strong>Apply with your resume and watch the status change. If an employer never answers, your credit comes back after ${14} days.</li></ol></section>
      <section class="band" aria-labelledby="why"><h2 id="why">Why every post and application costs a credit</h2>
        <div class="why"><div><h3>It keeps the board honest</h3><ul><li>Fake listings and mass applications get expensive fast, so fewer of them appear.</li><li>Posts are checked for links, emails and phone numbers, and a job is hidden after ${RULES.reportsToHide} reports.</li></ul></div>
          <div><h3>It is small and fair</h3><ul><li>1 credit is ₹10 in India, shown in your own currency elsewhere.</li><li>There are no subscriptions. You pay only when you post or apply.</li></ul></div></div>
        <div class="facts"><p><strong>Refunds are automatic.</strong> An application that gets no reply in ${14} days returns its credit. See the <a href="#/refunds">refund policy</a>.</p></div></section>
      <h2 id="open-jobs" tabindex="-1">Open jobs</h2>`;
    return { title: filtered ? 'Open jobs' : 'Lost your job? Be seen first', html: `
      ${heroHtml}
      <form class="card row" role="search" aria-label="Filter jobs" id="filter">
        <div class="grow"><label for="q">Keyword</label><input id="q" name="q" value="${esc(q.get('q') || '')}"></div>
        <div class="grow"><label for="loc">Location</label><input id="loc" name="loc" value="${esc(q.get('loc') || '')}"></div>
        <div><label class="sr-only" for="go">Search</label><button class="btn" id="go" type="submit" style="margin-top:1.9rem">Search</button></div>
      </form>
      <p class="muted" aria-live="polite">${jobs.length} job${jobs.length === 1 ? '' : 's'} found</p>
      ${jobs.map(j => `<article class="card"><h2 style="margin:0">${esc(j.title)}</h2>
        <dl class="meta"><dt>Location</dt><dd>${esc(j.location)}</dd><dt>Package</dt><dd>${esc(pkg(j))} <span class="muted">(current → expected)</span></dd><dt>Posted</dt><dd>${when(j.created)}</dd></dl>
        <p>${esc(j.description)}</p>
        <div class="row">${u?.role === 'seeker' ? `<button class="btn secondary" type="button" data-report="${j.id}" aria-label="Report ${esc(j.title)}">Report</button>` : ''}${fileLink(j.jd, 'Download job description')}
        ${u?.role === 'seeker' ? `<a class="btn" href="#/apply/${j.id}" aria-label="Apply for ${esc(j.title)}" style="display:inline-flex;align-items:center;text-decoration:none">Apply</a>`
          : !u ? `<a href="#/signin">Sign in to apply</a>` : ''}</div></article>`).join('') || '<p>No jobs match yet.</p>'}`,
      after() { document.getElementById('to-jobs')?.addEventListener('click', e => { e.preventDefault(); const t = document.getElementById('open-jobs'); t.scrollIntoView({ behavior: 'auto' }); t.focus(); });
        $main.querySelectorAll('[data-report]').forEach(b => b.addEventListener('click', async () => { try { await store.reportJob(b.dataset.report); say('Thanks, the job was reported.'); render(false); } catch (x) { say(x.message); } }));
        document.getElementById('filter').addEventListener('submit', e => { e.preventDefault(); const f = new FormData(e.target); location.hash = `#/?q=${encodeURIComponent(f.get('q'))}&loc=${encodeURIComponent(f.get('loc'))}`; }); } };
  },

  '/looking': async () => {
    const u = store.session(); if (!u) return redirect('#/signin'); if (u.role !== 'seeker') return redirect('#/');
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
    const u = store.session(); if (!u) return redirect('#/signin'); if (u.role !== 'poster') return redirect('#/');
    const q = new URLSearchParams(location.hash.split('?')[1] || '');
    const [people, jobs] = await Promise.all([store.listTalent({ q: q.get('q') || '', location: q.get('loc') || '' }), store.myJobs()]);
    const open = jobs.filter(j => j.open && (j.expires || Infinity) > Date.now());
    return { title: 'Find people', html: `
      <h1 id="h">People looking for work</h1>
      <form class="card row" role="search" aria-label="Filter people" id="filter">
        <div class="grow"><label for="q">Skill or role</label><input id="q" name="q" value="${esc(q.get('q') || '')}"></div>
        <div class="grow"><label for="loc">Location</label><input id="loc" name="loc" value="${esc(q.get('loc') || '')}"></div>
        <div><label class="sr-only" for="go">Search</label><button class="btn" id="go" type="submit" style="margin-top:1.9rem">Search</button></div>
      </form>
      <p class="muted" aria-live="polite">${people.length} ${people.length === 1 ? 'person' : 'people'} found</p>
      ${people.map(t => `<article class="card"><h2 style="margin:0">${esc(t.headline)} ${t.laidOff ? '<span class="badge">Recently lost job</span>' : ''}</h2>
        <dl class="meta"><dt>Name</dt><dd>${esc(t.ownerName)}</dd><dt>Location</dt><dd>${esc(t.location)}</dd><dt>Skills</dt><dd>${esc((t.skills || []).join(', '))}</dd>${t.expected ? `<dt>Expected</dt><dd>${esc(money(t.expected, t.currency))}</dd>` : ''}</dl>
        ${t.about ? `<p>${esc(t.about)}</p>` : ''}
        ${open.length ? `<div class="row"><label class="sr-only" for="j${t.id}">Job to invite ${esc(t.ownerName)} to</label>
          <select id="j${t.id}" style="width:auto">${open.map(j => `<option value="${j.id}">${esc(j.title)}</option>`).join('')}</select>
          <button class="btn" type="button" data-invite="${t.id}" aria-label="Invite ${esc(t.ownerName)}">Invite to apply</button></div>` : '<p class="muted"><a href="#/post">Post a job</a> to invite people.</p>'}</article>`).join('') || '<p>No one matches yet.</p>'}`,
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
      <fieldset style="border:0;padding:0;margin:.8rem 0 0"><legend style="font-weight:600">I want to <span class="hint">(new accounts only)</span></legend>
        <label style="font-weight:400"><input type="radio" name="role" value="seeker" checked style="width:auto;min-height:0"> Find a job (Applicant)</label>
        <label style="font-weight:400"><input type="radio" name="role" value="poster" style="width:auto;min-height:0"> Post jobs (Poster)</label></fieldset>
      <p id="err" class="error" role="alert"></p><p id="msg" role="status"></p>
      <button class="btn" type="submit">Continue</button>
      <p class="muted">${store.mode === 'demo' ? 'Demo mode: no password.' : 'We email you a sign-in link. No password needed.'}</p>
    </form>`,
    after() { document.getElementById('f').addEventListener('submit', async e => { e.preventDefault(); $('err').textContent = '';
      try { const r = await store.signIn({ email: $('email').value, name: $('name').value, role: new FormData(e.target).get('role') });
        if (r?.pending) { $('msg').textContent = `We sent a sign-in link to ${r.email}. Open it on this device to continue.`; return; }
        location.hash = store.session().role === 'poster' ? '#/post' : '#/'; render(); }
      catch (x) { fail(document.getElementById('err'), x); } }); } }),

  '/post': () => {
    const u = store.session();
    if (!u) return redirect('#/signin'); if (u.role !== 'poster') return redirect('#/');
    return { title: 'Post a job', html: `
      <h1 id="h">Post a job</h1>
      <form class="card" id="f" novalidate>
        <label for="t">Job title</label><input id="t" required maxlength="80">
        <label for="l">Location <span class="hint">(city, country, or Remote)</span></label><input id="l" required maxlength="80" autocomplete="off">
        <label for="cur">Currency</label><select id="cur">${ALL_CURRENCIES.map(c => `<option ${c === viewerCurrency() ? 'selected' : ''}>${c}</option>`).join('')}</select>
        <div class="grid two"><div><label for="c">Current package <span class="hint">(per year)</span></label><input id="c" type="number" inputmode="numeric" min="0"></div>
        <div><label for="e">Expected package <span class="hint">(per year)</span></label><input id="e" type="number" inputmode="numeric" min="0"></div></div>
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
          try { await store.createJob({ title: $('t').value, location: $('l').value, currency: $('cur').value, current: $('c').value, expected: $('e').value, description: d.value }, $('jd').files[0]);
            say('Job posted.'); location.hash = '#/my'; render(); } catch (x) { fail(err, x); if (sb) sb.disabled = false; } }); } };
  },

  '/my': async () => {
    const u = store.session(); if (!u) return redirect('#/signin');
    if (u.role === 'seeker') {
      const [apps, invites] = await Promise.all([store.myApplications(), store.myInvites()]);
      const applied = new Set(apps.map(a => a.jobId)); const pending = invites.filter(i => !applied.has(i.jobId));
      return { title: 'My applications', html: `<h1 id="h">My applications</h1>${pending.length ? `<h2>Invitations</h2>${pending.map(i => `<article class="card"><p>An employer invited you to apply for <strong>${esc(i.jobTitle)}</strong>.
        <a class="btn" href="#/apply/${i.jobId}" aria-label="Apply for ${esc(i.jobTitle)}" style="display:inline-flex;align-items:center;text-decoration:none">Apply${(u.freeInvitedApps || 0) < RULES.freeInvitedApps ? ' (free)' : ' (1 credit)'}</a></p></article>`).join('')}<h2>Applications</h2>` : ''}${apps.map(a => `<article class="card"><h2 style="margin:0">${esc(a.jobTitle)}</h2>
        <p>Status: <span class="badge ${a.status}">${label(a.status)}</span></p><p class="muted">Applied ${when(a.created)} · Updated ${when(a.updated)}</p></article>`).join('') || '<p>You have not applied to any jobs yet. <a href="#/">Browse jobs</a>.</p>'}` };
    }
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
    const u = store.session(); if (!u) return redirect('#/signin'); if (u.role !== 'seeker') return redirect('#/');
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
      after() { document.getElementById('f').addEventListener('submit', async e => { e.preventDefault(); const sb = e.target.querySelector('.btn'); if (sb?.disabled) return; if (sb) sb.disabled = true;
        try { await store.apply(jid, $('r').files[0], $('n').value); say('Application submitted.'); location.hash = '#/my'; render(); } catch (x) { if (sb) sb.disabled = false; fail(document.getElementById('err'), x); } }); } };
  },

  '/wallet': () => {
    const u = store.session(); if (!u) return redirect('#/signin');
    const cur = viewerCurrency(); const payCur = cur === 'INR' ? 'INR' : 'USD'; const packs = packsFor(payCur);
    return { title: 'Credits', html: `
      <h1 id="h">Credits</h1><p>You have <strong class="credit">${u.credits}</strong> credit${u.credits === 1 ? '' : 's'}. Each job post, application or "looking for work" post uses 1 credit.</p>
      <p class="muted">You pay in <strong>${payCur}</strong>${cur === payCur ? '' : ` (about ${money(packs[0].price, cur)} for ${packs[0].credits} credits in ${cur}; your bank converts it)`}.</p>
      <h2>Buy credits</h2>
      <div class="grid two">${packs.map((k, i) => `<div class="card"><h3>${k.credits} credit${k.credits === 1 ? '' : 's'}</h3><p>${money(k.price, payCur)} <span class="muted">(${money(k.price / k.credits, payCur)} each)</span></p>
        <button class="btn" data-pack="${i}" type="button">Pay ${money(k.price, payCur)}</button></div>`).join('')}</div>
      <p class="muted">${store.canTestPay ? 'Test mode: no real payment is taken. ' : ''}Payments use Razorpay (UPI, cards, international cards).</p>`,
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
let renderToken = 0;
async function render(moveFocus = true) {
  const token = ++renderToken;
  const raw = (location.hash || '#/').slice(1); const path = raw.split('?')[0];
  const [, a, b] = path.split('/'); const key = '/' + (a || '');
  let v;
  try { await store.refresh(); v = await (views[key] || views['/'])(b); }
  catch (e) { console.error(e); if (token !== renderToken) return; showError(); return; }
  if (!v || token !== renderToken) return; // a newer navigation won
  $main.innerHTML = v.html; document.title = `${v.title} · SerioHire`;
  renderNav(); v.after?.();
  if (moveFocus) { const h = document.getElementById('h'); if (h) { h.tabIndex = -1; h.focus(); } window.scrollTo(0, 0); }
}
addEventListener('hashchange', () => render());
try { await store.init(); } catch (e) { console.error(e); } // a bad or expired sign-in link must not stop the app
render();
