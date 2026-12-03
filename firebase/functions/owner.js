'use strict';
// Owner accounts post for free (to seed the board). The email list lives in a Firebase secret, never in git.
const parse = (list) => String(list || '').split(/[,\s;]+/).map((e) => e.trim().toLowerCase()).filter(Boolean);
// Only a VERIFIED sign-in email can match (email-link sign-in verifies it).
function isOwner(token, list) {
  const email = token && token.email_verified === true && typeof token.email === 'string' ? token.email.trim().toLowerCase() : '';
  return email !== '' && parse(list).includes(email);
}
const OWNER_POSTS_PER_DAY = 50;
module.exports = { isOwner, parse, OWNER_POSTS_PER_DAY };
