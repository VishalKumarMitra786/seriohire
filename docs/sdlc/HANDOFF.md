# Handoff: current state of SerioHire (for any new Claude session)

Exported 2026-12-07. To continue, paste this file into a new chat and say "continue from this session".

## Context
- User: Vishal, developer (.NET, Angular, Azure), India time zone, mostly on mobile. Replies short and plain.
- Project: SerioHire (seriohire.com), simple, low-cost, WCAG 2.2 AA/AAA job board on Firebase. Repo `VishalKumarMitra786/seriohire`. Staging: https://seriohire-staging.web.app (project `seriohire-staging`). Production project planned: `seriohire-prod`.
- 1 credit (Rs 10) per job post, skills post or application. 2 free welcome credits per person. Spend cap Rs 5,000 until earning.
- Standing rules: every change goes through the full SDLC (product-owner, architect, designer, developer, then qa-engineer and security-reviewer in parallel). Merge only with `Verdict: PASS` records and green `test` + `pr-gate`. Credits and money change only in Cloud Functions. No secrets in git.

## Done and deployed to staging (this and earlier segments)
- R19 scam screen; lone job card width; R20 signed-in home; R21 compact mobile header; R22 production plan (docs); R23 public counters ("Jobs posted", "Offers made"); R24 INR-only payments (no currency dropdown); email-link-only sign-in (R18 flag).
- R25 passkey sign-in: plan merged (PR #46), build merged (PR #47), workflow fix merged (PR #48). Staging functions deploy now succeeds. **Passkeys are OFF by default** (`SIGNIN_METHODS=['email']`, server `PASSKEY_ENABLED=false`).

## Passkey design (R25, ADR 0003)
- Firebase has no native passkeys. Own WebAuthn server in Cloud Functions with pinned `@simplewebauthn/server@13.3.3` (MIT). After a verified passkey, `createCustomToken` for the existing uid only.
- Passkey added only by a signed-in, email-verified member who signed in within 15 minutes; max 10. Sign-in uses discoverable credentials only (no email typed, no enumeration). Same account, no second welcome gift; passkey code never touches credits or ledger.
- UI: "Use passkey" button on sign-in, `#/security` page (add, list, remove), once-per-device nudge. Email link stays as account creation and recovery.
- Per-environment rpId/origin: staging `seriohire-staging.web.app`, production `seriohire.com`. Cost about Rs 0.0004 per sign-in.
- Reviews: QA PASS, security PASS (records in `docs/sdlc/reviews/r25-passkeys-*.md`).
- Works on PC browsers too (Windows Hello, Touch ID, or phone via QR). Tested only with a Chromium virtual authenticator, not a real device.
- Differs from the earlier "Passwordless login" chat, which proposed silent no-email passkey accounts with recovery codes. Not built: it would need new rules against free-credit abuse (for example no gift until a first payment). Possible later step.

## Before turning passkeys on (staging)
1. Check that the ID token from `signInWithCustomToken` carries `email` and `email_verified` (go/no-go; ADR has a fallback).
2. Enable the IAM Credentials API and grant Service Account Token Creator to the functions runtime service account.
3. Create Firestore TTL policies on `passkeyChallenges.expiresAt` and `passkeyUsage.expiresAt`.
4. Confirm the client IP header (`x-forwarded-for`) behaves as assumed on real Cloud Run.
5. Set `PASSKEY_ENABLED=true` for staging and add `"passkey"` to `SIGNIN_METHODS` (GitHub variable), redeploy.
6. Test on a real phone and a real PC.
Steps are in `docs/sdlc/RUNBOOK.md`.

## Open items for Vishal
- Answer (assumed yes): new dependency `@simplewebauthn/server`; passkeys tied to each site address (staging and production separate); 15-minute recent sign-in and verified email required.
- Add `OWNER_EMAILS` GitHub secret (business email plus backup) and re-run "Set secrets and deploy functions (staging)"; then run the one-time `backfillPublicStats` (RUNBOOK; dry run first). Counters show 0 until then.
- Keep Google and phone sign-in providers DISABLED in the Firebase console for launch.
- Send a screenshot of the page that "looked disgusting" (never received).
- Test branch protection in the GitHub web editor; set Google Cloud budget alerts (Rs 1,000 / 3,000 / 5,000); business email at GoDaddy; check Razorpay "International payments" status (INR only until Activated); legal-page business details (legal name, address, GST, support email, jurisdiction, refund policy).

## Next for me
- Run the staging checks above and prepare the IAM and TTL steps for Vishal.
- Production plan (R22): PR-1 env-config (per-env CSP, `SITE` in seo.js, `.firebaserc`, noindex staging), PR-2 prod workflows, PR-3 legal pages, PR-4 prod docs; owner console steps; App Check after launch.
- Low follow-ups: deploy-staging `SIGNIN_METHODS` check should reject multi-line values; COST-MODEL row for passkeys; R25 wording to match the design note (`#/security`, "Use passkey"); "sign out everywhere" control on Security page; ARCHITECTURE ADR-008 status from "proposed"; `esc(j.id)` in report/apply hrefs; tighten `currencyAllowed`; compact-nav axe test at 320; static legal pages have no counter strip; remove temporary IAM Admin role; 15 Feb 2027 billing upgrade.

## Working notes
- Use separate git worktrees for parallel agents; explicit `git add` paths; never commit node_modules. Local `origin/main` ref can be stale, so check `gh api repos/.../commits/main`.
- Use GitHub REST for PRs (`gh api`), squash merge. Force-push is blocked by the permission layer; merge main into the branch instead.
- Workflows: deploy-staging id 437841297 (hosting, rules), set-secrets-staging id 438063906 (secrets and functions).
- Reopen a PR to re-trigger `pr-gate`. A new requirement ID must land on main by a docs-only PR first.

## Update 2026-12-08 (knowledge transfer to Claude CLI)

### Who did what since the first note
- CLI session merged #50 (legal page business details, R22) and #51 (code review reference, R22). The cloud session had not reviewed them.
- Cloud session (claude.ai/code) started PR-1 and PR-2 of production (below).

### Production launch (R22) status: about 25%
- Done: plan and ADR 0001, `docs/sdlc/PRODUCTION.md`, legal details (#50).
- In flight (cloud session, branches pushed but no PR yet unless listed in open PRs): `feat/r22-env-config-v2` (PR-1: per-environment render script and CSP, SITE param in seo.js, `.firebaserc`, staging noindex) and `feat/r22-prod-workflows-v2` (PR-2: deploy-production.yml and set-secrets-production.yml, manual, typed PRODUCTION confirmation, `environment: production`). Each still needs a QA record and a security record (`Verdict: PASS`) before merge. Check `gh pr list` and the branches before starting the same work.
- Not started: PR-4 (RUNBOOK, COST-MODEL, PROCESS, ARCHITECTURE pointer, webhook URL notes).
- Owner steps (Vishal, console): create `seriohire-prod` with billing; budget alerts Rs 1,000 / 3,000 / 5,000; domain seriohire.com; business email; Razorpay live keys and webhook; production GitHub secrets and environment approval; first deploy; go-live smoke test (real Rs 10 payment, refund, sign-in, scam screen, accessibility).

### Decisions and trade-offs to remember
- INR only until Razorpay International payments shows Activated. Flag `INTERNATIONAL_PAYMENTS=false`.
- Email-link sign-in only at launch. Google and phone providers stay disabled in the Firebase console (SMS cost and abuse).
- Passkeys are built but off. A no-email passkey account (recovery codes, silent signup) was discussed and NOT built; it would need rules against free-credit farming (for example no welcome gift until a first payment). Treat as a new requirement through the full SDLC.
- Cost guardrail: under about Rs 0.5 per paid action. Spend cap Rs 5,000 until earning.
- Every change goes through the SDLC with QA and security records. Never push to `main`. Force-push is blocked by the permission layer; merge main into the branch instead.
- Local `origin/main` can be stale; check `gh api repos/VishalKumarMitra786/seriohire/commits/main`.

### How the two sessions stay in sync
- The repo is the shared memory. `git pull` first; each side uses its own branch and a separate worktree; merge only through PRs with green `test` and `pr-gate`.
- Read this file, `CLAUDE.md`, `docs/sdlc/ROADMAP.md` and `REQUIREMENTS.md` at the start. Update this file at the end of each work session.

## Update 2026-12-08 (later): production code is in place
- Merged: #53 (PR-1 per-environment render script, CSP, SITE param, `.firebaserc`, staging noindex), #54 (PR-2 production deploy and set-secrets workflows), #55 (hardening: render step and `--config firebase.production.json`, Razorpay empty-secret guard, strict whole-value input checks, js-yaml devDependency).
- Production workflows are manual (`workflow_dispatch`), main only, typed `PRODUCTION`, `environment: production`. They cannot run until the `seriohire-prod` project, the GitHub `production` environment (required reviewer, main-only branch rule) and its secrets exist.
- Still open, before the first production deploy: pin GitHub actions to commit SHAs and enable Dependabot for actions; consider an `rzp_live_` key prefix check; PR-4 docs (RUNBOOK, COST-MODEL, PROCESS, ARCHITECTURE pointer, webhook URL); staging static pages (`index.html`, legal pages) still carry the production canonical (noindex limits harm); after the next staging deploy confirm staging serves noindex and Google/phone sign-in still work; when `authDomain` moves to seriohire.com add the apex to frame-src with a test.
- Owner steps unchanged (see the first note and `PRODUCTION.md`). Staging items still open: `OWNER_EMAILS` secret, counter backfill, passkey go/no-go checks.

## Update 2026-12-08: production docs (R22 PR-4)
- `PRODUCTION.md` is now the ordered owner checklist (replaces the older step list above); `RUNBOOK.md` has release, rollback, webhook URL, alerts, refund balance check and data deletion; COST-MODEL has the production and passkey rows.
- Open: legal text fixes (M1 to M4, L1); no way to delete another member's data except by hand (a "Delete my account" control or owner-only function needs a requirement); PROCESS.md environments section; R22 acceptance criteria and ROADMAP PROD-1 still mention three sign-in methods although launch is email link only (R18).
