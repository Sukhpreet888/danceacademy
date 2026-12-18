# Pending work

Nothing is partly built. Everything below is either a known issue or an item **offered but never approved** — ask the user before starting any of it. Originals: `docs/handover-2026-12-16/07_PENDING_WORK/`.

## Redesign in progress (approved 17 Dec)
1. ✅ Remove chats, quick questions, AI assistant and Posts by students (built 17 Dec).
2. ✅ Teacher profile: subjects, boards (CBSE, ICSE, State Board, IB, IGCSE), weekly 1-hour slots (6 am–10 pm IST), batch size — visible to students on `/teachers/[slug]` and class pages (built 17 Dec). Subject list editable by Super Admin.
3. ✅ Student sign-up: name, email, phone, parent's phone + email code (built 17 Dec). **Live with Gmail since 17 Dec** (was: the code only switches on once the user adds Gmail settings in Vercel) (`EMAIL_PROVIDER=smtp`, `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=465`, `SMTP_USER`, `SMTP_PASS` = Gmail app password, `EMAIL_FROM`); until then students sign up without a code.
4. ✅ (built 17 Dec) Student picks one subject → board → slot; sees up to 5 matching teachers (shuffled, active subscription); books demos; 3 demos per subject; since 18 Dec a child can add several subjects (each its own request, ₹99 for its demos, approved by the Super Admin, its own teacher), counted automatically once the demo time has passed. After the 3 demos: ✅ the student chooses one of those teachers (final) and has weekly ₹100 classes at their slot, paid before each class (built 17 Dec). Class (1–12) added 17 Dec. Weekly classes and demos are in the Calendar pages since 17 Dec.
5. ✅ Class posts and the class marketplace removed (built 18 Dec); old data kept in the database, unused.

## Known issues
| # | Issue | Fix |
|---|---|---|
| K1 | The only live teacher (Nisha Kulkarni) has no payment QR, so students can't join her class | She adds a QR under Earnings & billing |
| K2 | Email not delivered (`EMAIL_PROVIDER=log`); password reset needs admin help | D6 (user said "leave this" on 01 Dec) |
| K3 | Super Admin `admin@batchwise.app` may still use the seeded demo password (removed from README on 17 Dec, but still in git history and the seed code of a public repo) | User changes it at `/account`; optionally make the repo private |
| K4 | Preview deployments share the production DB | Separate preview DB if previews are used |
| K5 | Public Jitsi needs the teacher to sign in (Google/GitHub/Facebook) to start a room | Solved once `DAILY_API_KEY` is added (Nexora class room, built 18 Dec) |
| K8 | **Nexora class room switched off by choice** (user, 18 Dec: "I am not using daily api key now"). The code stays; without `DAILY_API_KEY` Join opens the teacher's slot link, then their general meeting link, then Jitsi. No recordings or auto-ending meanwhile. To switch it on later: add `DAILY_API_KEY` in Vercel and redeploy. | On hold (user) |
| K6 | Unpaid (DUE) students can join live sessions | D2 |
| K7 | Cron runs once a day (Hobby) | Vercel Pro or an external pinger |

## Offered features (not approved)
| ID | Feature | Effort |
|---|---|---|
| D2 | Only PAID students can join live sessions | XS |
| D4 | Embedded video (JaaS / Daily.co, needs a key) | M |
| D5 | Custom domain + `APP_URL` | XS (DNS by user) |
| D6 | Email via SMTP | S + SMTP credentials |
| D8 | Delete unused env vars `STUDENT_PASSWORD_KEY`, `BOOTSTRAP_TOKEN` | XS (user, in Vercel) |

## Proposed roadmap (not approved)
- **P0 (security):** P0-1 change Super Admin password (K3; README already cleaned 17 Dec) · P0-2 decide on the 13 demo accounts in production (needs explicit approval before deleting) · P0-3 delete unused secrets (D8).
- **P1 (money loop):** P1-1 get teachers to add a QR; optional admin list of "teachers without QR" · P1-2 email (D6) · P1-3 decide D2 (D1 done 17 Dec).
- **P2 (polish):** custom domain (D5) 
- **P3 (tech debt):** separate preview DB · remove unused deps (exceljs, pdf-lib, recharts) and dead bootstrap route · ESLint config · embedded video (D4) · FKs for `*UserId` columns · internal rename only if wanted (high risk).

## Technical debt
Internal `batchwise` naming (deliberate) · repo/project named `danceacademy` · unused deps · disabled bootstrap route · no ESLint config · no FKs on `*UserId` columns · hand-applied prod migrations (no `_prisma_migrations`) · preview shares prod DB · only e2e tests, no CI · leftover enum values from the organisation era.
