# Pending work

Nothing is partly built. Everything below is either a known issue or an item **offered but never approved** — ask the user before starting any of it. Originals: `docs/handover-2026-12-16/07_PENDING_WORK/`.

## Known issues
| # | Issue | Fix |
|---|---|---|
| K1 | The only live teacher (Nisha Kulkarni) has no payment QR, so students can't join her class | She adds a QR under Earnings & billing |
| K2 | Email not delivered (`EMAIL_PROVIDER=log`); password reset needs admin help | D6 (user said "leave this" on 01 Dec) |
| K3 | Super Admin `admin@batchwise.app` still uses the public demo password `Admin@123` (in README of a public repo) | User changes it at `/account`; remove demo passwords from README or make the repo private |
| K4 | Preview deployments share the production DB | Separate preview DB if previews are used |
| K5 | Public Jitsi needs the teacher to sign in (Google/GitHub/Facebook) to start a room | D4 |
| K6 | Unpaid (DUE) students can join live sessions | D2 |
| K7 | Cron runs once a day (Hobby) | Vercel Pro or an external pinger |
| K8 | README says "20 checks"; there are 27 | README refresh (P2-3) |
| K9 | Marketing copy mentions "200 AI chats" while AI is off | D3 |

## Offered features (not approved)
| ID | Feature | Effort |
|---|---|---|
| D1 | Free enrolment for teacher-added students | S |
| D2 | Only PAID students can join live sessions | XS |
| D3 | Reword "AI chats" marketing text | XS |
| D4 | Embedded video (JaaS / Daily.co, needs a key) | M |
| D5 | Custom domain + `APP_URL` | XS (DNS by user) |
| D6 | Email via SMTP | S + SMTP credentials |
| D7 | Turn on AI assistant (`ANTHROPIC_API_KEY`) | XS (key by user) |
| D8 | Delete unused env vars `STUDENT_PASSWORD_KEY`, `BOOTSTRAP_TOKEN` | XS (user, in Vercel) |

## Proposed roadmap (not approved)
- **P0 (security):** P0-1 change Super Admin password + clean README (K3) · P0-2 decide on the 13 demo accounts in production (needs explicit approval before deleting) · P0-3 delete unused secrets (D8).
- **P1 (money loop):** P1-1 get teachers to add a QR; optional admin list of "teachers without QR" · P1-2 email (D6) · P1-3 decide D1/D2.
- **P2 (polish):** custom domain (D5) · AI text (D3) or enable AI (D7) · README refresh (K8).
- **P3 (tech debt):** separate preview DB · remove unused deps (exceljs, pdf-lib, recharts) and dead bootstrap route · ESLint config · embedded video (D4) · FKs for `*UserId` columns · internal rename only if wanted (high risk).

## Technical debt
Internal `batchwise` naming (deliberate) · repo/project named `danceacademy` · unused deps · disabled bootstrap route · no ESLint config · no FKs on `*UserId` columns · hand-applied prod migrations (no `_prisma_migrations`) · preview shares prod DB · only e2e tests, no CI · leftover enum values from the organisation era.
