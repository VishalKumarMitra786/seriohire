'use strict';
// R22 outreach (ADR 0007): the one employer template. Text only: no addresses, no recipient data.
// NOT YET APPROVED. This is a neutral placeholder. The owner approves the final wording in chat; only then is the
// approved hash set (setOutreachApproval or the console). Any edit here changes the hash, so approval lapses by itself.
// Keep identical to docs/growth/templates/employer-v1.txt (a unit test checks the two match).
const crypto = require('crypto');

const TEMPLATE = {
  id: 'employer-v1',
  senderName: 'SeroHire',
  subject: 'NOT YET APPROVED: placeholder subject',
  // {{company}} is the only substitution, escaped for plain text by outreach.js.
  body: 'Hello {{company}},\n\nNOT YET APPROVED: this is a neutral placeholder, not the final message.\n\nSeroHire is a simple job board: https://seriohire.com',
  optOut: 'If you do not want to hear from us, reply STOP and we will not write again.',
};

// sha256 over the exact text, sender name, subject and opt-out line.
function templatesHash(t = TEMPLATE) {
  return crypto.createHash('sha256').update(JSON.stringify([t.id, t.senderName, t.subject, t.body, t.optOut])).digest('hex');
}

module.exports = { TEMPLATE, templatesHash };
