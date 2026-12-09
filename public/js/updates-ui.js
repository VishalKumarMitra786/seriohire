// R28 screens: #/emails (the member's setting) and #/stop-email/<ref> (the link in each email, no sign-in). Loaded on demand.
const $ = (id) => document.getElementById(id);
const busy = (b, on) => { b.disabled = on; on ? b.setAttribute('aria-busy', 'true') : b.removeAttribute('aria-busy'); };

export function settingsView({ store, esc }) {
  const u = store.session(); const email = String(u.email || '').includes('@') ? u.email : '';
  return { title: 'Email updates', html: `<div class="upd"><h1 id="h">Email updates</h1>
    <p>At most one email a day about new applications, invitations and status changes. No names or job titles.</p>
    <form class="card" id="uf" novalidate>
      <label class="check"><input type="checkbox" id="uon" ${u.emailOff === true ? '' : 'checked'}> <span>Email me updates</span></label>
      <p class="muted">${email ? `Sent to ${esc(email)}, only once that address is verified.` : 'Your account has no email address, so nothing is sent.'}</p>
      <p id="umsg" role="status"></p><p id="uerr" class="error" role="alert"></p>
      <button class="btn" type="submit">Save</button>
    </form></div>`,
  after() {
    $('uf').addEventListener('submit', async (e) => {
      e.preventDefault(); const b = e.target.querySelector('.btn'); if (b.disabled) return; busy(b, true);
      $('uerr').textContent = ''; $('umsg').textContent = 'Saving.';
      const on = $('uon').checked;
      try { await store.setEmailUpdates(on); $('umsg').textContent = on ? 'Saved. Email updates are on.' : 'Saved. Email updates are off.'; }
      catch { $('umsg').textContent = ''; $('uerr').textContent = 'We could not save that. Try again.'; }
      busy(b, false); b.focus();
    });
  } };
}

// Opening the link changes nothing (mail scanners open links); the button does.
export function stopView(ref, { store }) {
  return { title: 'Stop update emails', html: `<div class="upd"><h1 id="h">Stop update emails</h1>
    <p>Press the button to stop daily update emails. You do not need to sign in.</p>
    <p id="smsg" role="status" tabindex="-1"></p><p id="serr" class="error" role="alert" tabindex="-1"></p>
    <p><button class="btn" type="button" id="sgo">Stop emails</button></p></div>`,
  after() {
    $('sgo').addEventListener('click', async () => {
      const b = $('sgo'); if (b.disabled) return; busy(b, true); $('serr').textContent = ''; $('smsg').textContent = 'Working.';
      try {
        await store.stopUpdateEmail(ref || '');
        b.remove(); $('smsg').innerHTML = 'Done. We will not send update emails. <a href="#/emails">Email settings</a> can turn them on again.'; $('smsg').focus();
      } catch (x) {
        busy(b, false); $('smsg').textContent = '';
        $('serr').textContent = x.message === 'This link does not work.' ? 'This link does not work. Sign in and open Email updates, or write to support@seriohire.com.' : 'We could not do that. Try again.';
        $('serr').focus();
      }
    });
  } };
}
