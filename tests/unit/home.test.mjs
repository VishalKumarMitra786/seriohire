import test from 'node:test';
import assert from 'node:assert/strict';
import { firstName, greeting, creditWord, welcomeHtml, emptyJobsHtml } from '../../public/js/home.js';
const esc = (s = '') => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const count = (s, re) => (s.match(re) || []).length;

test('R20 greeting uses the first name and falls back to Welcome back', () => {
  assert.equal(firstName('  Vishal  Kumar '), 'Vishal');
  assert.equal(greeting('Vishal Kumar'), 'Hi, Vishal');
  assert.equal(greeting(''), 'Welcome back');
  assert.equal(greeting(undefined), 'Welcome back');
  assert.equal(greeting('   '), 'Welcome back');
});

test('R20 credit word is singular only for 1', () => {
  assert.equal(creditWord(1), 'credit'); assert.equal(creditWord(0), 'credits'); assert.equal(creditWord(5), 'credits');
});

test('R20 welcome panel: one h1, balance as text, links, no marketing', () => {
  const h = welcomeHtml({ name: 'Asha Rao', credits: 5 }, esc);
  assert.equal(count(h, /<h1/g), 1);
  assert.match(h, /Hi, Asha/);
  assert.match(h, /<strong class="credit">5<\/strong><span class="sr-only"> credits<\/span>/);
  for (const href of ['#/wallet', '#/post', '#/looking', '#/talent', '#/myjobs', '#/my'])  assert.ok(h.includes(`href="${href}"`), href);
  assert.doesNotMatch(h, /Seriously|How it works|Why a credit|hero/);
  assert.doesNotMatch(h, /role="status"/);
  assert.match(h, /<a class="btn" href="#\/post">Post job/);
  assert.match(h, /<a class="btn secondary" href="#\/wallet">Buy credits/);
  assert.equal(count(h, /class="btn"/g), 1);
});

test('R20 one credit is singular for screen readers; no nudge', () => {
  const h = welcomeHtml({ name: 'A', credits: 1 }, esc);
  assert.match(h, /<span class="sr-only"> credit<\/span>/); assert.doesNotMatch(h, /role="status"/);
});

test('R20 zero credits: nudge shown and Buy credits is the only primary', () => {
  const h = welcomeHtml({ name: 'A', credits: 0 }, esc);
  assert.match(h, /role="status"><p>You have 0 credits\. Buy 1 to post or apply\./);
  assert.match(h, /<a class="btn" href="#\/wallet">Buy credits/);
  assert.equal(count(h, /class="btn"/g), 1);
  assert.match(h, /<a class="btn secondary" href="#\/post">Post job/);
});

test('R20 the name is escaped', () => {
  const h = welcomeHtml({ name: '<img src=x onerror=1> Z', credits: 2 }, esc);
  assert.ok(!h.includes('<img')); assert.match(h, /Hi, &lt;img/);
});

test('R20 empty states', () => {
  assert.match(emptyJobsHtml({ filtered: true, signedIn: true }), /No jobs match\. Try a shorter keyword or clear the location\..*href="#\/">Clear search/);
  assert.match(emptyJobsHtml({ filtered: false, signedIn: true }), /href="#\/looking">post your skills/);
  assert.doesNotMatch(emptyJobsHtml({ filtered: false, signedIn: false }), /href/);
});

test('R20 the heading is described by the balance so a screen reader hears both', async () => {
  const { welcomeHtml } = await import('../../public/js/home.js');
  const h = welcomeHtml({ name: 'Asha Rao', credits: 5 }, (x) => x);
  assert.match(h, /<h1 id="h"[^>]*aria-describedby="bal"/);
  assert.match(h, /id="bal"[^>]*>.*5.*credits/s);
  assert.match(welcomeHtml({ name: 'A', credits: '<b>' }, (x) => x), /class="credit">0</);
});
