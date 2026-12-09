// R26 part 3: the claim screen (#/claim) for a signed-in person whose verified address a post was added for. Loaded on demand.
// Nothing moves until a button is pressed. Design: docs/design/owner-import.md ("Claim").
import { addedLabel } from './import-rules.js';

const $ = (id) => document.getElementById(id);
const busy = (b, on) => { b.disabled = on; on ? b.setAttribute('aria-busy', 'true') : b.removeAttribute('aria-busy'); };
export const CLAIM_STATEMENT = 'I am this person, or I may act for this employer.';

export async function claimView({ store, esc, render }) {
  const rows = await Promise.resolve(store.myImports?.()).then((r) => r || [], () => []);
  const card = (r) => `<article class="card item" data-claim="${esc(r.id)}" aria-labelledby="t${esc(r.id)}"><h2 class="ct" id="t${esc(r.id)}" tabindex="-1">${esc(r.title)}</h2>
    <p class="added">${esc(addedLabel(r.name))}</p><p class="muted">${r.kind === 'job' ? 'Job post' : 'Skills post'}</p>
    <p>${CLAIM_STATEMENT}</p>
    <div class="actions" data-actions><button class="btn secondary" type="button" data-no aria-label="Not mine: ${esc(r.title)}">Not mine</button><button class="btn" type="button" data-yes aria-label="This is mine: ${esc(r.title)}">This is mine</button></div></article>`;
  const body = rows.length ? `<p class="lead">SerioHire added ${rows.length === 1 ? 'this post' : 'these posts'} for the email address you signed in with. Nothing changes until you choose.</p>
      <div class="cards" id="claim-cards">${rows.map(card).join('')}</div>`
    : '<p>No posts were added for your email address.</p><p><a href="#/">Go to jobs</a></p>';
  return { title: 'Posts added for you', html: `<div class="imp"><h1 id="h">Posts added for you</h1><p id="claim-msg" role="status" tabindex="-1"></p>${body}</div>`,
    after() {
      const say = (m) => { const el = $('claim-msg'); if (el) { el.textContent = m; el.focus(); } };
      document.querySelectorAll('[data-claim]').forEach((el) => {
        const id = el.dataset.claim; const bar = el.querySelector('[data-actions]'); const orig = bar.innerHTML; const title = el.querySelector('h2').textContent;
        const bind = () => {
          bar.querySelector('[data-yes]').addEventListener('click', async (e) => {
            const b = e.currentTarget; if (b.disabled) return; busy(b, true); $('claim-msg').textContent = 'Working.';
            try {
              const r = await store.claimImport(id);
              const where = r.kind === 'job' ? '<a href="#/myjobs">My jobs</a>' : '<a href="#/looking">My posts</a> and <a href="#/my">My applications</a>';
              el.innerHTML = `<h2 class="ct" tabindex="-1">${esc(title)}</h2><p>This post is yours now. Applications and invitations held for it were moved to you. See it in ${where}.</p>`;
              $('claim-msg').textContent = ''; say(`${title} is yours now.`);
            } catch (x) { busy(b, false); say(x.message); }
          });
          bar.querySelector('[data-no]').addEventListener('click', () => ask());
        };
        // Not mine asks once more (an inline Keep / confirm row, no dialog), because it removes the post and cannot be undone.
        const ask = () => {
          bar.innerHTML = `<p>Not yours? We remove ${esc(title)} and do not email this address again. This cannot be undone.</p>
            <button class="btn secondary" type="button" data-keep>Keep</button><button class="btn secondary" type="button" data-sure>Not mine, remove it</button>`;
          const keep = bar.querySelector('[data-keep]'); keep.focus();
          const back = () => { bar.innerHTML = orig; bind(); bar.querySelector('[data-no]').focus(); };
          keep.addEventListener('click', back);
          bar.onkeydown = (e) => { if (e.key === 'Escape' && bar.querySelector('[data-keep]')) { e.stopPropagation(); back(); } };
          bar.querySelector('[data-sure]').addEventListener('click', async (e) => {
            const b = e.currentTarget; if (b.disabled) return; busy(b, true); $('claim-msg').textContent = 'Working.';
            try { await store.rejectImport(id); el.remove(); say(`${title} was removed. We will not email this address again.`); }
            catch (x) { busy(b, false); say(x.message); }
          });
        };
        bind();
      });
    } };
}
