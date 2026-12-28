# Security review: payment gateway switch, PR1 (ADR 0008), re-review

Verdict: PASS

Reviewed commit: 4d1c3a4c3d73a8681668d1869f7a0e4570805141

Re-review of changes since 364b821: set-secrets workflows only add the two Cashfree secrets to the env block, the loop list and the unset-placeholder fallback (same handling as the other optional secrets; values are written to a temp file, CLI output goes to /dev/null, nothing echoed; no new triggers or permissions; no other workflow changes). payflow missing() treats unset-placeholder as unconfigured (webhook 503, no order call). Cashfree refund doc id is now <cf_payment_id>_<refund_id> (earlier low finding 4 fixed). Scan: 283 files clean. Unit tests 435, 430 pass, 5 baseline failures only (R5, legal sync, R21 CSS, passkey, R22 SITE_URL). No high or medium findings; earlier low findings 1-3, 5-7 stand as recorded (separator and webhook retry timestamp to prove in sandbox).
