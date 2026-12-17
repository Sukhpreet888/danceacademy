# Known bugs and issues

**No functional bugs were open when the handover was requested.** All 27 e2e checks passed and the latest deployment is READY. The items below are known issues, gaps and caveats, not regressions.

| # | Issue | Impact | Workaround / fix |
|---|---|---|---|
| K1 | The only live teacher (Nisha Kulkarni) has no payment QR | Students can't join her class (by design since the QR became mandatory) | She adds a QR under Earnings & billing |
| K2 | Email isn't delivered (`EMAIL_PROVIDER=log`) | Password-reset emails and notification emails never reach users | Configure SMTP (D6). The user said "leave this" on 01 Dec |
| K3 | The Super Admin's default password is public (in the README of a public repo) | Account takeover risk | Change the password at `/account`; remove the demo passwords from the README |
| K4 | Previews share the production DB | A test on a preview URL writes real data | Use separate Preview env vars or a dev database if previews are used |
| K5 | On public Jitsi, a moderator must sign in to Google, GitHub or Facebook to start the room | Students wait until the teacher signs in | A paid embedded provider (D4) |
| K6 | Unpaid (DUE) students can join live sessions | Possible free attendance | One-line change (D2) if wanted |
| K7 | Cron runs once a day (Hobby) | Queued external notifications (if enabled) go out at most daily; in-app notifications are immediate | Vercel Pro for more frequent crons, or an external pinger with `CRON_SECRET` |
| K8 | `README.md` says "20 checks" for `test:market`; there are 27 | Documentation drift | Update the README |
| K9 | Some marketing copy still mentions "200 AI chats" while the AI is off | Possible confusion | Reword (D3) |
| K10 | Historical: PDF receipts showed "Rs." instead of ₹ (font has no ₹ glyph) | None now: the receipts feature was removed with the organisation system | — |

## Bugs resolved during development (for reference)
- **28 Nov, enrol form had no student field:** fixed in 5ca9401.
- **28 Nov, "super admin login not working":** there was no seed data in production yet. Fixed by the one-time bootstrap (e8d5833), then the bootstrap was disabled.
- **01 Dec, "assistant not turned on":** the `ANTHROPIC_API_KEY` was missing. Clear notices added (b428e8f); later replaced by quick questions (b6d6ee1).
- **02 Dec, live site broken about 20 minutes:** code was deployed before the DB migration had been approved. Fixed after "go ahead".
- **10 Dec, payment-proof previews broken locally:** local storage had no uploader record. `putPrivate` now always stores proofs in the DB.
- **10 Dec, e2e failures after the mandatory QR:** the check order was adjusted (ownership is checked before the QR), and the tests set a QR for the yearly teacher.
- **10 Dec, seed `updateMany` blocked by RLS:** now uses `asPlatform`.
- **Local only:** Prisma P3009 (migration marked failed after manual apply), resolved with `prisma migrate resolve --applied`.
