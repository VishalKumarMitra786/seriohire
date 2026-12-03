import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { isOwner, parse } = createRequire(import.meta.url)('../../firebase/functions/owner.js');

test('R17 parse splits on commas, spaces and semicolons and lowercases', () => {
  assert.deepEqual(parse(' A@x.com, b@x.com;C@X.com\n'), ['a@x.com', 'b@x.com', 'c@x.com']);
  assert.deepEqual(parse(undefined), []);
});
test('R17 only a verified email on the list is an owner', () => {
  const list = 'Boss@x.com, second@x.com';
  assert.equal(isOwner({ email: 'boss@x.com', email_verified: true }, list), true);
  assert.equal(isOwner({ email: 'BOSS@x.com', email_verified: true }, list), true);
  assert.equal(isOwner({ email: 'boss@x.com', email_verified: false }, list), false, 'unverified email never counts');
  assert.equal(isOwner({ email: 'other@x.com', email_verified: true }, list), false);
  assert.equal(isOwner({}, list), false); assert.equal(isOwner(null, list), false);
  assert.equal(isOwner({ email: 'boss@x.com', email_verified: true }, ''), false, 'empty list means nobody');
});
