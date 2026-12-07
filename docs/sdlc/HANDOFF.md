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
