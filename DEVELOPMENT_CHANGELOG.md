# Development changelog

Newest first. Record every significant change: date, what changed, why (the user's request), what was verified locally and live. The detailed history before 2026-12-17 (25 commits, 28 Nov – 10 Dec 2026) is in `docs/handover-2026-12-16/03_CLAUDE_HISTORY/DEVELOPMENT_CHANGELOG.md` and `04_GITHUB/COMMIT_HISTORY.md`.

## 2026-12-17 — README cleanup
- **Change:** removed the demo passwords from `README.md` (emails kept; the seed still prints the password locally), corrected the test count (20 → 27), listed `STORAGE_PROVIDER=database`, dropped the outdated "login emails" note (feature removed 02 Dec) and the old "Bright Academy" example. No app code changed.
- **Why:** user asked to push the docs and clean up the README (roadmap P0-1 / K3, K8).
- **Note:** the old passwords stay visible in git history, so changing the Super Admin password at `/account` is still the real fix.

## 2026-12-17 — Takeover by a new Claude account
- **Change:** no application code changed. Added project memory files (`CLAUDE.md`, `PROJECT_CONTEXT.md`, `DEVELOPMENT_CHANGELOG.md`, `PENDING_WORK.md`, `DECISIONS.md`) and preserved the handover package docs in `docs/handover-2026-12-16/`.
- **Verified (read-only):** GitHub `main` at `e6feb87`, identical to the handover source; Supabase schema counts match the docs; Vercel latest production deployment READY on `e6feb87`; env var names match (not decrypted); no runtime errors in 7 days.
- **Verified locally:** fresh Postgres 16, 12 migrations + seed, `test:market` 27/27, typecheck and build pass.
- **Not verified:** the live pages themselves (this session's network can't reach the site yet).

## Summary of earlier work (before takeover)
| Date | Main change |
|---|---|
| 2026-11-28 | Initial multi-tenant academy SaaS "Batchwise"; deployed to Vercel + Supabase schema `batchwise` |
| 2026-12-01 | Teacher marketplace (posts, chat assistant, ₹200 plan, ₹100 fee 30/70, admin ledger) |
| 2026-12-02 | Organisation system removed (marketplace only); yearly plan; affiliates (20%, no limit); quick questions |
| 2026-12-03 | Calendar with Jitsi; "My posts"; weekly timetables; teachers add students; posts by students |
| 2026-12-10 | QR payments (platform QR for subscriptions, teacher QR for fees); QR mandatory; favicon; rebrand to Nexora Tutors |
| 2026-12-16 | Handover package produced (no code changes) |
