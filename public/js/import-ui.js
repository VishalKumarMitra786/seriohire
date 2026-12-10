// R26 screens (docs/design/owner-import.md): #/import (owner) and #/remove/<ref> (the person, no sign-in). Loaded on demand.
import { cleanAddress, suggestAddress, addedLabel, HOW } from './import-rules.js';
import { money } from './pricing.js';
import { PAUSED_NOTE } from './home.js';

const $ = (id) => document.getElementById(id);
const STATUS = { pending: 'Not live', unclaimed: 'Live', claimed: 'Taken over', removing: 'Removing', removed: 'Removed' };
const SEND_FAILED = 'The email was not sent, so the post is not live. Choose Send again.';
const MAX_FILE = 2 * 1024 * 1024;
const b64 = (bytes) => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(s); };
const localToday = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
const busy = (b, on) => { b.disabled = on; on ? b.setAttribute('aria-busy', 'true') : b.removeAttribute('aria-busy'); };

function card(r, esc, canSend) {
  const act = r.status === 'pending' || r.status === 'unclaimed';
  const status = r.status === 'unclaimed' && !r.live ? 'Closed' : STATUS[r.status] || r.status;
  return `<article class="card item" data-imp="${esc(r.id)}"><h3 class="ct" tabindex="-1">${esc(r.title)}</h3>
    <p><span class="badge">${status}</span> <span class="muted">${r.kind === 'job' ? 'Job post' : 'Skills post'}${r.name ? ` · ${esc(r.name)}` : ''}${r.email ? ` · ${esc(r.email)}` : ''}</span></p>
    ${r.status === 'pending' && r.error ? '<p class="error">The email was not sent.</p>' : ''}${r.stopped ? '<p class="muted">They asked us to stop emails.</p>' : ''}
    ${act ? `<div class="actions" data-actions>${r.canResend && canSend ? `<button class="btn secondary" type="button" data-again aria-label="Send again: ${esc(r.title)}">Send again</button>` : ''}
      <button class="btn secondary" type="button" data-bounce aria-label="Mark bounced: ${esc(r.title)}">Mark bounced</button>
      <button class="btn secondary" type="button" data-rm aria-label="Remove ${esc(r.title)}">Remove</button></div>` : ''}</article>`;
}

// R26 part 2: paste or upload, and an AI service pre-fills the form below. The owner checks it; nothing is published from here.
const aiBox = () => `<fieldset id="ai"><legend>Fill it from a document (optional)</legend>
      <p class="hint">Paste the text, or choose one PDF or DOCX file up to 2 MB. The form below is filled in for you to check. Nothing is published until you press Publish now.</p>
      <label for="at">Paste the text <span class="hint">(up to 12,000 characters)</span></label><textarea id="at" maxlength="12000" rows="6" autocomplete="off"></textarea>
      <label for="af">Or choose a file <span class="hint">(PDF or DOCX)</span></label><input id="af" type="file" accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document">
      <label class="check"><input type="checkbox" id="c3"> <span>They agreed that this text is sent to Google's Gemini AI service to be read. We do not keep the document. Fill in how and when they agreed below.</span></label>
      <button class="btn secondary" type="button" id="aigo">Fill the form</button>
      <p id="aierr" class="error" role="alert" tabindex="-1"></p><p id="aimsg" role="status" tabindex="-1"></p></fieldset>`;

export async function importView({ store, esc, render }) {
  let aiId = ''; // record of the last AI fill (the server checks it again; it only says AI was used)
  const access = await store.importAccess();
  if (!access.owner) return { title: 'Add a post', html: '<div class="imp"><h1 id="h">Add a post</h1><p>This page is not available.</p><p><a href="#/">Go to jobs</a></p></div>' };
  let rows = null, next = null; try { const page = await store.listImports(); rows = page.imports; next = page.next ?? null; } catch { rows = null; }
  // R27: paused means no new or re-sent posts. Removing still works.
  const paused = await Promise.resolve(store.sitePaused?.()).then((p) => p === true, () => false);
  const form = paused ? PAUSED_NOTE : access.enabled ? `
    <form class="card" id="imf" novalidate>
      ${access.peopleEnabled ? '<label for="ik">Post type</label><select id="ik"><option value="job">Job post</option><option value="talent">Person looking for work</option></select>'
        : '<h2 id="fh">Add a job post</h2><input type="hidden" id="ik" value="job">'}
      ${access.aiEnabled ? aiBox() : ''}
      <label for="in" id="inl">Employer name</label><input id="in" maxlength="60" autocomplete="off">
      <label for="it" id="itl">Job title</label><input id="it" maxlength="80" autocomplete="off">
      <label for="il">Location <span class="hint">(city, country, or Remote)</span></label><input id="il" maxlength="80" autocomplete="off">
      <div id="isbox" hidden><label for="is">Skills <span class="hint">(separate with commas, up to 10)</span></label><input id="is" autocomplete="off"></div>
      <label for="ie">Expected package <span class="hint">(₹ per year, optional)</span></label><input id="ie" type="number" inputmode="numeric" min="0">
      <label for="id" id="idl">Short description <span class="hint">(optional, up to 280 characters)</span></label><textarea id="id" maxlength="280"></textarea>
      <fieldset><legend>Their email</legend>
        <label for="m1">Email</label><input id="m1" type="email" autocomplete="off" spellcheck="false">
        <label for="m2">Email again</label><input id="m2" type="email" autocomplete="off" spellcheck="false"></fieldset>
      <fieldset><legend>Their agreement</legend>
        <label for="how">How they agreed</label><select id="how"><option value="">Choose one</option>${HOW.map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select>
        <label for="on">Date they agreed</label><input id="on" type="date" max="${localToday()}">
        <label class="check"><input type="checkbox" id="c1"> <span>They agreed that we publish this post.</span></label>
        <label class="check"><input type="checkbox" id="c2"> <span>They agreed to get email at this address.</span></label></fieldset>
      <p id="err" class="error" role="alert" tabindex="-1"></p>
      <button class="btn" type="submit">Review</button>
    </form>
    <section class="card" id="confirm" hidden aria-labelledby="ch"><h2 id="ch" tabindex="-1">Check before publishing</h2>
      <dl class="meta" id="sum"></dl><p id="typo" class="error"></p>
      <p>No credit is used. The post goes live when the email is accepted.</p>
      <p id="cerr" class="error" role="alert" tabindex="-1"></p>
      <div class="actions"><button class="btn secondary" type="button" id="edit">Edit</button><button class="btn" type="button" id="pub">Publish now</button></div></section>`
    : '<div class="facts"><p>Import is switched off. You can still remove posts below.</p></div>';
  const list = rows === null ? '<p role="alert">We could not load the list. Reload the page to try again.</p>'
    : rows.length ? `<div class="cards" id="imp-cards">${rows.map((r) => card(r, esc, access.enabled && !paused)).join('')}</div>${next != null ? '<p><button class="btn secondary" type="button" id="more">Show more</button></p>' : ''}` : '<p>No posts added yet.</p>';

  return { title: 'Add a post', html: `<div class="imp"><h1 id="h"${paused ? ' aria-describedby="paused-note"' : ''}>Add a post</h1><p class="lead">Only with the person’s agreement.</p>
    <p id="imp-msg" role="status" tabindex="-1"></p>${form}
    <h2 id="imp-list" tabindex="-1">Added posts</h2>${list}</div>`,
  after() {
    // Re-draw the list, then say what happened and put focus on the message.
    const done = async (msg) => { await render(false); const m = $('imp-msg'); if (m) { m.textContent = msg; m.focus(); } };
    wireForm(done);
    document.querySelectorAll('[data-imp]').forEach((el) => wireCard(el, done));
    // Older posts: each press adds the next page below, keeps focus on the first new card, and says how many arrived.
    $('more')?.addEventListener('click', async (e) => {
      const b = e.currentTarget; if (b.disabled) return; busy(b, true);
      try {
        const page = await store.listImports(next); next = page.next ?? null;
        const box = $('imp-cards'); const had = box.children.length;
        box.insertAdjacentHTML('beforeend', page.imports.map((r) => card(r, esc, access.enabled && !paused)).join(''));
        [...box.children].slice(had).forEach((el) => wireCard(el, done));
        $('imp-msg').textContent = `Showed ${page.imports.length} more.`; box.children[had]?.querySelector('h3')?.focus();
        if (next == null) { b.parentElement.remove(); } else busy(b, false);
      } catch (x) { busy(b, false); $('imp-msg').textContent = x.message; }
    });
  } };

  function values() {
    const kind = $('ik').value; const job = kind === 'job';
    return { kind, ownerName: $('in').value.trim(), location: $('il').value.trim(), expected: $('ie').value,
      ...(job ? { title: $('it').value.trim(), description: $('id').value.trim() } : { headline: $('it').value.trim(), about: $('id').value.trim(), skills: $('is').value }),
      ...(aiId ? { aiRecordId: aiId } : {}), email: $('m1').value.trim(), emailAgain: $('m2').value.trim(), how: $('how').value, agreedOn: $('on').value, agreedPublish: $('c1').checked, agreedEmail: $('c2').checked };
  }
  // The first thing wrong, and the field to fix. The server checks everything again.
  function problem(v) {
    if (!v.ownerName) return [`Enter the ${v.kind === 'job' ? 'employer name' : 'name'}.`, 'in'];
    if (!(v.title || v.headline)) return [`Enter the ${v.kind === 'job' ? 'job title' : 'role wanted'}.`, 'it'];
    if (!v.location) return ['Enter a location.', 'il'];
    if (v.kind === 'talent' && !v.skills.trim()) return ['Add at least one skill.', 'is'];
    if (!cleanAddress(v.email)) return ['Enter one email address, with no spaces or other characters.', 'm1'];
    if (cleanAddress(v.emailAgain) !== cleanAddress(v.email)) return ['The two email addresses do not match.', 'm2'];
    if (!v.how) return ['Choose how they agreed.', 'how'];
    if (!v.agreedOn || v.agreedOn > localToday()) return ['Enter the date they agreed. It cannot be in the future.', 'on'];
    if (!v.agreedPublish || !v.agreedEmail) return ['Tick both boxes. Publish only with their agreement.', v.agreedPublish ? 'c2' : 'c1'];
    return null;
  }
  function wireForm(done) {
    const f = $('imf'); if (!f) return;
    const confirm = $('confirm');
    $('ik').addEventListener('change', () => {
      const job = $('ik').value === 'job';
      $('inl').textContent = job ? 'Employer name' : 'Name';
      $('itl').textContent = job ? 'Job title' : 'Role wanted';
      $('idl').firstChild.textContent = job ? 'Short description ' : 'About them ';
      $('isbox').hidden = job;
      aiId = ''; // an AI fill belongs to one post type
    });
    wireAi();
    let pending = null;
    f.addEventListener('submit', (e) => {
      e.preventDefault(); const v = values(); const bad = problem(v);
      $('err').textContent = bad ? bad[0] : '';
      f.querySelectorAll('[aria-invalid]').forEach((x) => x.removeAttribute('aria-invalid'));
      if (bad) { const x = $(bad[1]); x.setAttribute('aria-invalid', 'true'); x.focus(); return; }
      const email = cleanAddress(v.email); const better = suggestAddress(email);
      pending = { ...v, typoOk: !!better }; // shown below, so pressing Publish now confirms the address as written
      const rows = [['Email', email], ['Type', v.kind === 'job' ? 'Job post' : 'Skills post'], ['Name', v.ownerName], [v.kind === 'job' ? 'Job title' : 'Role wanted', v.title || v.headline],
        ['Location', v.location], ...(v.kind === 'talent' ? [['Skills', v.skills]] : []), ...(v.expected ? [['Expected package', money(Number(v.expected), 'INR')]] : []),
        ...((v.description || v.about) ? [[v.kind === 'job' ? 'Description' : 'About', v.description || v.about]] : [])];
      $('sum').innerHTML = rows.map(([k, t]) => `<dt>${k}</dt><dd>${esc(t)}</dd>`).join('');
      $('typo').textContent = better ? `Check the address. Did you mean ${better}?` : '';
      $('cerr').textContent = ''; $('imp-msg').textContent = '';
      f.hidden = true; confirm.hidden = false; $('ch').focus();
    });
    $('edit').addEventListener('click', () => { confirm.hidden = true; f.hidden = false; $('m1').focus(); });
    $('pub').addEventListener('click', async () => {
      const b = $('pub'); if (b.disabled || !pending) return; busy(b, true); $('edit').disabled = true; $('cerr').textContent = ''; $('imp-msg').textContent = 'Publishing. Sending the email.';
      try { const r = await store.createImport(pending); await done(r.live ? 'Published. The post is live and the email is on its way.' : SEND_FAILED); }
      catch (x) { busy(b, false); $('edit').disabled = false; $('imp-msg').textContent = ''; $('cerr').textContent = x.message; $('cerr').focus(); }
    });
  }
  function wireAi() {
    const go = $('aigo'); if (!go) return;
    const fail = (m, focus) => { $('aimsg').textContent = ''; $('aierr').textContent = m; (focus ? $(focus) : $('aierr')).focus(); };
    go.addEventListener('click', async () => {
      if (go.disabled) return; $('aierr').textContent = ''; $('aimsg').textContent = '';
      const text = $('at').value.trim(); const file = $('af').files[0];
      if (!text && !file) return fail('Paste the text or choose a file first.', 'at');
      if (text && file) return fail('Use the pasted text or the file, not both.', 'at');
      if (file && file.size > MAX_FILE) return fail('The file is over 2 MB. Paste the text instead.', 'af');
      if (!$('c3').checked) return fail('Tick the box to say they agreed to an AI service reading their document.', 'c3');
      if (!$('how').value) return fail('Choose how they agreed, below, first.', 'how');
      const on = $('on').value; if (!on || on > localToday()) return fail('Enter the date they agreed, below, first. It cannot be in the future.', 'on');
      busy(go, true); $('aimsg').textContent = 'Reading the document. This takes a few seconds.';
      try {
        const data = { kind: $('ik').value, aiConsent: true, how: $('how').value, agreedOn: on, ...(file ? { file: { data: b64(new Uint8Array(await file.arrayBuffer())) } } : { text }) };
        const r = await store.extractImport(data);
        const set = (id, v) => { if (v) $(id).value = v; };
        const x = r.fields || {}; const job = data.kind === 'job';
        set('in', x.ownerName); set('it', job ? x.title : x.headline); set('il', x.location); set('id', job ? x.description : x.about);
        if (!job) set('is', (x.skills || []).join(', '));
        if (x.expected) $('ie').value = String(x.expected);
        aiId = r.recordId || ''; $('at').value = ''; $('af').value = ''; // the document is not kept
        const left = (r.skipped || []).length ? ` We left out ${r.skipped.join(', ')} because it did not pass our checks. Type it yourself.` : '';
        $('aimsg').textContent = `The form is filled in. Check every field and fix anything wrong before you publish. Nothing is published yet.${left}`; $('aimsg').focus();
      } catch (e) { fail(`${e.message || 'AI fill did not work.'}`.replace(/\s*$/, ''), null); }
      finally { busy(go, false); }
    });
  }
  function wireCard(el, done) {
    const id = el.dataset.imp; const bar = el.querySelector('[data-actions]'); if (!bar) return;
    const orig = bar.innerHTML; const title = el.querySelector('h3').textContent;
    const run = async (b, work, msg) => {
      if (b.disabled) return; busy(b, true); $('imp-msg').textContent = 'Working.';
      try { const r = await work(); await done(msg(r)); } catch (x) { busy(b, false); await done(x.message); }
    };
    // An inline Keep / confirm row, as on the Security page (no dialog).
    const ask = (text, extra, yesText, work, msg, back) => {
      bar.innerHTML = `<p>${text}</p>${extra}<button class="btn secondary" type="button" data-keep>Keep</button><button class="btn secondary" type="button" data-yes>${yesText}</button>`;
      const keep = bar.querySelector('[data-keep]'); keep.focus();
      const restore = () => { bar.innerHTML = orig; bind(); bar.querySelector(back).focus(); };
      keep.addEventListener('click', restore);
      bar.onkeydown = (e) => { if (e.key === 'Escape' && bar.querySelector('[data-keep]')) { e.stopPropagation(); restore(); } };
      bar.querySelector('[data-yes]').addEventListener('click', (e) => { const never = bar.querySelector('input'); run(e.currentTarget, () => work(!!never && never.checked), msg); });
    };
    const bind = () => {
      bar.querySelector('[data-again]')?.addEventListener('click', (e) => run(e.currentTarget, () => store.resendImport(id), (r) => (r.sent ? 'Email sent.' : SEND_FAILED)));
      bar.querySelector('[data-bounce]').addEventListener('click', () => ask(`Mark ${esc(title)} as bounced? This removes the post and stops email to the address.`, '', 'Mark bounced',
        () => store.markImportBounced(id), () => 'Post removed. We will not email that address.', '[data-bounce]'));
      bar.querySelector('[data-rm]').addEventListener('click', () => ask(`Remove ${esc(title)}? This cannot be undone.`,
        '<label class="check"><input type="checkbox"> <span>They asked for no more email.</span></label>', 'Remove',
        (never) => store.revokeImport(id, never), () => 'Post removed.', '[data-rm]'));
    };
    bind();
  }
}

const LINK_BAD = 'This link does not work.';
export async function removeView(ref, { store, esc }) {
  const shell = (body) => ({ title: 'Your post on SerioHire', html: `<div class="imp"><h1 id="h">Your post on SerioHire</h1>${body}</div>` });
  let r;
  try { r = await store.previewImport(ref || ''); }
  catch (x) {
    return shell(x.message === LINK_BAD ? '<p role="alert">This link does not work. It may be old or incomplete.</p><p><a href="#/contact">Write to us</a> and we will remove the post.</p>'
      : '<p role="alert">We could not open this page. Reload it to try again.</p>');
  }
  if (r.status === 'removed') return shell('<p>This post was removed. There is nothing else to do.</p>');
  const live = r.status === 'pending' || r.status === 'unclaimed';
  const p = r.post;
  const post = live && p ? `<article class="card"><h2 class="ct">${esc(p.title)}</h2><p class="added">${esc(addedLabel(p.name))}</p>
      <dl class="meta"><dt>Type</dt><dd>${r.kind === 'job' ? 'Job post' : 'Skills post'}</dd><dt>Location</dt><dd>${esc(p.location)}</dd>${p.skills.length ? `<dt>Skills</dt><dd>${esc(p.skills.join(', '))}</dd>` : ''}${p.expected ? `<dt>Package</dt><dd>${esc(money(p.expected, p.currency))}</dd>` : ''}</dl>
      ${p.text ? `<p>${esc(p.text)}</p>` : ''}</article>
      <p id="note">Nothing changes until you press a button. Removing cannot be undone, and stops our emails.</p>
      <p>To take the post over, <a href="#/signin">sign in</a> with this email address and choose "This is mine".</p>` :'<p>This post has been taken over. <a href="#/signin">Sign in</a> to manage your post.</p>';
  const buttons = `<div class="actions" id="acts">${r.stopped ? '' : '<button class="btn secondary" type="button" id="stop">Stop emailing me</button>'}${live ? '<button class="btn" type="button" id="gone">Remove this post</button>' : ''}</div>`;
  return { ...shell(`${post}<p id="msg" role="status" tabindex="-1">${r.stopped ? 'Emails are stopped.' : ''}</p><p id="err" class="error" role="alert" tabindex="-1"></p>${buttons}`),
    after() {
      const act = (b, work, then) => b?.addEventListener('click', async () => {
        if (b.disabled) return; busy(b, true); $('err').textContent = ''; $('msg').textContent = 'Working.';
        try { await work(); then(); $('msg').focus(); } catch (x) { busy(b, false); $('msg').textContent = ''; $('err').textContent = x.message; $('err').focus(); }
      });
      act($('stop'), () => store.stopImportEmail(ref), () => { $('stop').remove(); $('msg').textContent = 'Done. We will not email you again. The post is still there.'; });
      act($('gone'), () => store.removeImport(ref), () => {
        document.querySelector('.imp article')?.remove(); $('note')?.remove(); $('acts').remove(); $('msg').textContent = 'Your post was removed. We will not email you again.';
      });
    } };
}
