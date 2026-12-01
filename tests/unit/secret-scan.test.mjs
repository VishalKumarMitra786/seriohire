import test from 'node:test';
import assert from 'node:assert/strict';
import { scanText } from '../../scripts/secret-scan.mjs';

// Fake credentials are assembled at runtime so this repo never contains a real-looking literal.
const fakeGoogle = 'AI' + 'za' + 'A'.repeat(35);
const fakeRzp = 'rzp_' + 'live_' + 'abcdefghij1234';

test('flags a Firebase/Google API key', () => assert.equal(scanText('a.js', `apiKey: '${fakeGoogle}'`).length >= 1, true));
test('flags a Razorpay key', () => assert.equal(scanText('a.js', `const k = "${fakeRzp}"`).length >= 1, true));
test('flags private key blocks and service accounts', () => {
  assert.equal(scanText('a.txt', '-----BEGIN PRIVATE ' + 'KEY-----').length, 1);
  assert.equal(scanText('a.json', '"type": "service_account"').length, 1);
});
test('blocks forbidden file names even when empty', () => {
  for (const f of ['.env', '.env.local', 'public/js/config.local.js', 'serviceAccountKey.json', 'x/firebase-adminsdk-1.json', 'id.pem'])
    assert.equal(scanText(f, '').length, 1, f);
});
test('allows normal code, the example config and secret names without values', () => {
  assert.deepEqual(scanText('public/js/config.local.example.js', "apiKey: 'REPLACE_ME'"), []);
  assert.deepEqual(scanText('f.js', "defineSecret('RAZORPAY_KEY_SECRET')"), []);
  assert.deepEqual(scanText('f.js', 'const total = price * 100;'), []);
});
test('allow marker suppresses a reviewed line', () => assert.deepEqual(scanText('a.js', `x = '${fakeGoogle}' // secret-scan:allow`), []));
