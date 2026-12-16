import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { normEmail, normPhone, identityKeys } = createRequire(import.meta.url)('../../firebase/functions/identity.js');
test('R16 email and phone normalise to one identity', () => {
  assert.equal(normEmail(' Jo.Hn+a@GoogleMail.com '), 'john@gmail.com');
  assert.equal(normEmail('a.b+c@corp.com'), 'a.b@corp.com', 'dots only matter for Gmail');
  assert.equal(normEmail('nope'), ''); assert.equal(normPhone('+91 98765-43210'), '919876543210'); assert.equal(normPhone('12'), '');
  assert.equal(normPhone('+14155550123'), '', 'only Indian mobiles count'); assert.equal(normPhone('+911234567890'), '');
});
test('R16 only verified identities produce keys', () => {
  assert.deepEqual(identityKeys({ email: 'a@x.com', email_verified: false }), []);
  assert.equal(identityKeys({ email: 'a@x.com', email_verified: true }).length, 1);
  assert.equal(identityKeys({ email: 'a@x.com', email_verified: true, phone_number: '+919876543210' }).length, 2);
});

const { isDisposableEmail, DOMAINS } = createRequire(import.meta.url)('../../firebase/functions/disposable-domains.js');
test('R16 disposable blocklist: size, lowercase, subdomains, case, plus tags, no false positives', () => {
  assert.ok(DOMAINS.size >= 150); for (const d of DOMAINS) assert.equal(d, d.toLowerCase());
  assert.ok(isDisposableEmail('a@mailinator.com') && isDisposableEmail('a@SUB.Mailinator.COM') && isDisposableEmail('a@deep.sub.guerrillamail.com'));
  assert.ok(isDisposableEmail(normEmail('Jo+tag@10MinuteMail.com')));
  assert.ok(!isDisposableEmail('a@notmailinator.org') && !isDisposableEmail('a@gmail.com') && !isDisposableEmail('a@com') && !isDisposableEmail('') && !isDisposableEmail('nope'));
});
