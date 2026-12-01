# Test plan

| Level | Tool | Covers |
|---|---|---|
| Unit | node:test | screenText rules, currency conversion, SEO renderers, store rules (caps, expiry, reports) |
| E2E | Playwright | R1-R3, R5, R6 flows on mobile and desktop |
| Accessibility | axe-core (WCAG 2.2 AA) | every screen, light and dark, zero violations |
| Rules | Firebase emulator (planned, Sprint 1) | R4, R7 Firestore and Storage rules |
| Search quality | golden queries (planned, Sprint 3) | R9 ranking vs keyword baseline |
| Security | security-reviewer checklist | each release |
| Smoke | Playwright against staging | after each deploy |

Traceability: each test names its requirement ID (for example "R6 blocks links").
