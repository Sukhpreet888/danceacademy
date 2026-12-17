# Environment variables: names only

Production values live **only** in Vercel (encrypted). Nothing below is a real value. Placeholders are in `<angle brackets>`.

## Currently set in Vercel (12), read on 2026-12-16 without decrypting
| Name | Type | Targets | Purpose / format |
|---|---|---|---|
| `DATABASE_URL` | sensitive | prod, preview | `postgresql://batchwise_app.lqhyqkhlwlsxoazousif:<PASSWORD>@aws-1-ap-northeast-2.pooler.supabase.com:6543/postgres?schema=batchwise&pgbouncer=true&connection_limit=1` (transaction pooler, RLS enforced) |
| `DIRECT_URL` | sensitive | prod, preview | `postgresql://batchwise_app.lqhyqkhlwlsxoazousif:<PASSWORD>@aws-1-ap-northeast-2.pooler.supabase.com:5432/postgres?schema=batchwise` (session pooler; Prisma tooling only) |
| `SESSION_SECRET` | sensitive | prod, preview | 32+ random characters. **The current code doesn't read it.** Sessions are random tokens stored as SHA-256 hashes. Listed in `.env.example`; keeping it is harmless |
| `CRON_SECRET` | sensitive | prod, preview | 32+ random characters. Bearer token for `/api/cron/tick` (Vercel Cron sends it automatically) |
| `APP_URL` | plain | prod, preview | `https://danceacademy-tau.vercel.app` (links in notifications) |
| `EMAIL_PROVIDER` | plain | prod, preview | `log` (no emails sent). `smtp` to enable |
| `SMS_PROVIDER` | plain | prod, preview | `log` |
| `WHATSAPP_PROVIDER` | plain | prod, preview | `log` |
| `STORAGE_PROVIDER` | plain | prod, preview | `database` |
| `ALLOW_DEMO_BOOTSTRAP` | plain | prod | `false`. Keep it false |
| `BOOTSTRAP_TOKEN` | sensitive | prod | Only read by `/api/admin/bootstrap`, which is disabled while `ALLOW_DEMO_BOOTSTRAP=false` (the token was already rotated). Safe to delete |
| `STUDENT_PASSWORD_KEY` | sensitive | prod, preview | **Unused** since 02 Dec (the feature was removed). Safe to delete |

Checked on 2026-12-16: these are every `process.env.*` name the code reads (`grep` over `src/`, `scripts/`, `prisma/`), plus `DATABASE_URL`, which is read by `prisma/schema.prisma`.

## Optional (not set) — add only when enabling the feature
| Name | Enables |
|---|---|
| `ANTHROPIC_API_KEY` (+ optional `ANTHROPIC_MODEL`) | AI answers to typed chat questions |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM` | Email delivery (with `EMAIL_PROVIDER=smtp`) |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_SMS_FROM`, `TWILIO_WHATSAPP_FROM` | SMS / WhatsApp via Twilio |
| `META_WA_TOKEN`, `META_WA_PHONE_NUMBER_ID` | WhatsApp Cloud API |
| `NOTIFY_WEBHOOK_URL`, `NOTIFY_WEBHOOK_SECRET` | Generic webhook notifications |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_STORAGE_BUCKET` | `STORAGE_PROVIDER=supabase` |
| `EMAIL_BLOCKED_DOMAINS` | Optional list of email domains the email adapter won't send to |
| `PRISMA_LOG`, `PRISMA_QUIET` | Local debugging only |

## Local `.env` template
```dotenv
DATABASE_URL="postgresql://batchwise_app:<app_pw>@localhost:5432/batchwise"
DIRECT_URL="postgresql://batchwise_owner:<owner_pw>@localhost:5432/batchwise"
APP_URL="http://localhost:3000"
SESSION_SECRET="<random-32+>"
CRON_SECRET="<random-32+>"
EMAIL_PROVIDER="log"
SMS_PROVIDER="log"
WHATSAPP_PROVIDER="log"
STORAGE_PROVIDER="local"
# ANTHROPIC_API_KEY=""
```

## Where to get production values if needed
- **Database password:** Supabase Dashboard → Project → Database (reset the `batchwise_app` password only if you're also updating Vercel).
- **Other secrets:** in Vercel; they can't be read back once set (sensitive). If one is lost, generate a new value and update it in Vercel.
- **Never paste these into a chat with Claude.**
