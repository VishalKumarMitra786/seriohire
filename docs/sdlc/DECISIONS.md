# Owner decision log

Rule: Claude adds every owner decision here on the same day it is made. ADRs (`docs/sdlc/adr/`) stay for architecture; this log is for everything else the owner decides (scope, money, policy, vendors). Newest decisions go at the bottom. Never put secrets or personal data here.

| Date | Decision | Why | Who decides / revisit |
|---|---|---|---|
| 8 Dec 2026 | Razorpay is INR only; no international approval is pending (R24). | Razorpay does not support international payments for us, so everyone sees and pays in INR. | Owner; revisit only if Razorpay offers international payments. |
| 8 Dec 2026 | Production Firebase project is `seriohire`; staging is `seriohire-staging`. | Keeps real members and money apart from testing (R22). | Owner; fixed. |
| 9 Dec 2026 | Import is required at launch: job posts only. People import stays behind its own off switch. | Launch needs real jobs on the board; importing people raises consent and privacy questions. | Owner; revisit people import after launch. |
| 9 Dec 2026 | No lawyer before launch. Do not ask again. | Owner decision on cost and timing. | Owner; revisit only if the owner raises it. |
| 9 Dec 2026 | Passkeys are parked: off in production and in staging. | Testing was confusing for the owner; not needed for launch. | Owner; revisit after launch. |
| 10 Dec 2026 | Spend pause: a budget of Rs 5,000 per month stops spending until there is traffic. | Limits cost while the board has no traffic. | Owner; revisit when traffic arrives. |
| 10 Dec 2026 | Billing: stay on "My Billing Account" (trial credit Rs 27,707, ends 3 Mar 2027). Move both projects to "SerioHire Individual" in Feb 2027, earlier on any warning. | Use the trial credit while it lasts, then switch before it ends. | Owner; revisit in Feb 2027. |
| 10 Dec 2026 | graphify declined. | Owner chose not to adopt it. | Owner; revisit only if the owner raises it. |
| 11 Dec 2026 | Claude may approve production deploys it starts from main for already reviewed code (QA and security PASS, green checks), and reports after each. Stays with the owner: Razorpay live keys and webhook; budget and billing; any new paid service; switching features on in production (Import, email updates, AI fill, claim); anything that deletes or restores data. | Speeds up safe releases while money, keys and data stay with the owner. | Owner; revisit if a deploy goes wrong. |
| 11 Dec 2026 | Sellbird (cold-email tool) only as a separate tool on a sandbox or separate domain, with no integration. Deferred until AI fill and a real Import test are done. | Avoids risk to the main domain and keeps launch focus. | Owner; revisit after the Import test. |
| 11 Dec 2026 | Staging Import test is on: owner import, import email and AI fill switched on in staging only (PR #81). | Needed for the real Import test before launch (R26). | Owner; production switches stay with the owner. |
| 11 Dec 2026 | Gemini keys for Import are on the paid tier (projects `seriohire` and `seriohire-staging`, Tier 1) with Gemini prepaid credit of Rs 500, auto reload off. | Free tier limits are too low for Import; prepaid credit caps spend. | Owner; revisit when credit runs low. |
| 11 Dec 2026 | The old billing account's business verification cannot be completed (owner has no business documents): do not upload anything. If Google shows a deadline before Feb 2027, move both projects to "SerioHire Individual" before it, and set up the spend pause and budget again there. | No documents exist to upload; moving accounts avoids losing service. | Owner; revisit on any Google deadline or warning. |
| 11 Dec 2026 | Production site is live at seriohire.com. Razorpay website review is submitted with a reviewer test mailbox (a dedicated mailbox, deleted after approval). | Razorpay needs a live site and a way to test sign-in. | Owner; delete the mailbox after approval. |
| 11 Dec 2026 | Growth team roles created (seo-specialist, growth-marketer, content-writer, job-sourcer); they plan and draft only; owner approves anything external or paid. | Gives launch work structure without risk to money, domain or reputation. | Owner; revisit after the first plans. |
