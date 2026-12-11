# Outreach SMTP env values (PR 88): security review

Scope: full `git diff origin/main...HEAD` at c4aaa0a (three env files, one new unit test; no workflow, rules, function or secret changes). Tests were read, not run.

## Checks
- No secret or personal data: the additions are `OUTREACH_SMTP_HOST=smtp.gmail.com`, `OUTREACH_SMTP_PORT=465` (public values) and `SITE_URL=https://seriohire.com` (local.env only, equal to the code default). The login stays in Firebase secrets (`OUTREACH_SMTP_USER`, `OUTREACH_SMTP_PASSWORD`).
- Switches unchanged: `OUTREACH_ENABLED=false` in all three files, and every import, AI and passkey line is untouched (the diff shows only added lines). No production behaviour change: the values equal the code defaults in index.js.
- No redirect or downgrade: the transport in index.js uses `secure: c.port === 465`, `requireTLS: true`, TLS 1.2 minimum, `rejectUnauthorized: true`, no pooling, file and URL access disabled. There is no plaintext fallback. Host and port are the only env-controlled values, and they now come from committed, reviewed files (plus the code default). An override of the host would need an edit to production.env or a deploy-time param, and a PR editing production.env is governed by pr-gate and CODEOWNERS-style review like any other change. Even a changed host would get the SMTP login only over verified TLS.
- New test `tests/unit/env-params.test.mjs` only reads index.js and the env files from the repo with `readFileSync`; it writes nothing, makes no network calls and prints no values beyond names.

## Findings
High: none. Medium: none.
- L1 (Low, note): the host is env-driven, so a reviewed edit to production.env could point the SMTP login at another server. TLS certificate validation limits this to a host with a valid certificate. This is accepted: the file is under pr-gate and the switch is off.

Reviewed commit: c4aaa0a97b49d4f27c9d6353054daf9e3cc0f3d0

Verdict: PASS