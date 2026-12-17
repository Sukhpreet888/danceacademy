# File inventory

Generated 2026-12-16. Folder → file count and size. `01_SOURCE_CODE` mirrors the git tree at `e6feb87` (150 files).

| Folder | Files | Size |
|---|---|---|
| 00_START_HERE | 7 | 40K |
| 01_SOURCE_CODE | 150 | 1.9M |
| 02_PROJECT_DOCUMENTATION | 6 | 52K |
| 03_CLAUDE_HISTORY | 4 | 64K |
| 04_GITHUB | 4 | 24K |
| 05_SUPABASE | 19 | 280K |
| 06_VERCEL | 3 | 16K |
| 07_PENDING_WORK | 4 | 20K |
| 08_NEW_CLAUDE_PROMPTS | 2 | 16K |

## Documentation files (excluding 01_SOURCE_CODE and MIGRATIONS)
```
     520  00_START_HERE/FILE_INVENTORY.md.tmp
    4621  00_START_HERE/MIGRATION_COMPLETENESS_REPORT.md
    3800  00_START_HERE/NEW_CLAUDE_SETUP_INSTRUCTIONS.md
    2037  00_START_HERE/PROJECT_HANDOVER_CHECKLIST.md
    3791  00_START_HERE/PROJECT_OVERVIEW.md
    4063  00_START_HERE/README_MIGRATION.md
    4113  02_PROJECT_DOCUMENTATION/API_DOCUMENTATION.md
    5248  02_PROJECT_DOCUMENTATION/BUSINESS_LOGIC.md
    3394  02_PROJECT_DOCUMENTATION/COMPLETE_PROJECT_DOCUMENTATION.md
   14282  02_PROJECT_DOCUMENTATION/FEATURE_DOCUMENTATION.md
    6756  02_PROJECT_DOCUMENTATION/PROJECT_ARCHITECTURE.md
    3077  02_PROJECT_DOCUMENTATION/UI_UX_DOCUMENTATION.md
    4458  03_CLAUDE_HISTORY/CLAUDE_CONVERSATION_HANDOVER.md
    5966  03_CLAUDE_HISTORY/DEVELOPMENT_CHANGELOG.md
    4089  03_CLAUDE_HISTORY/IMPORTANT_DECISIONS.md
   37170  03_CLAUDE_HISTORY/ORIGINAL_REQUIREMENTS.md
     780  04_GITHUB/BRANCH_DETAILS.md
    5952  04_GITHUB/COMMIT_HISTORY.md
    1604  04_GITHUB/GIT_MIGRATION_INSTRUCTIONS.md
    2904  04_GITHUB/REPOSITORY_DETAILS.md
   45692  05_SUPABASE/COMPLETE_SCHEMA.sql
    1309  05_SUPABASE/DATABASE_FUNCTIONS.sql
   29015  05_SUPABASE/DATABASE_SCHEMA.md
   11477  05_SUPABASE/RLS_POLICIES.sql
    2043  05_SUPABASE/STORAGE_CONFIGURATION.md
    4361  05_SUPABASE/TABLE_RELATIONSHIPS.md
    3017  06_VERCEL/DEPLOYMENT_DOCUMENTATION.md
    1696  06_VERCEL/DEPLOYMENT_INSTRUCTIONS.md
    3626  06_VERCEL/ENVIRONMENT_VARIABLES_TEMPLATE.md
    1797  07_PENDING_WORK/DEVELOPMENT_ROADMAP.md
    2963  07_PENDING_WORK/KNOWN_BUGS.md
    1178  07_PENDING_WORK/PENDING_FEATURES.md
    1710  07_PENDING_WORK/TECHNICAL_DEBT.md
    1860  08_NEW_CLAUDE_PROMPTS/CONTINUE_DEVELOPMENT_PROMPT.md
    6396  08_NEW_CLAUDE_PROMPTS/MASTER_PROJECT_CONTEXT_PROMPT.md
     (this file)  00_START_HERE/FILE_INVENTORY.md
```

## Migrations
```
20261128131212_init
20261128131300_rls_constraints
20261128190000_stored_files
20261201100000_teacher_marketplace
20261202090000_student_logins_permission
20261202120000_student_viewable_password
20261202150000_remove_staff_student_logins
20261203090000_marketplace_only
20261204090000_post_faqs
20261205090000_class_sessions
20261206090000_student_requests
20261210090000_qr_payments
migration_lock.toml
```

## Source files
```
.env.example
.gitignore
README.md
next.config.ts
package-lock.json
package.json
postcss.config.mjs
prisma/migrations/20261128131212_init/migration.sql
prisma/migrations/20261128131300_rls_constraints/migration.sql
prisma/migrations/20261128190000_stored_files/migration.sql
prisma/migrations/20261201100000_teacher_marketplace/migration.sql
prisma/migrations/20261202090000_student_logins_permission/migration.sql
prisma/migrations/20261202120000_student_viewable_password/migration.sql
prisma/migrations/20261202150000_remove_staff_student_logins/migration.sql
prisma/migrations/20261203090000_marketplace_only/migration.sql
prisma/migrations/20261204090000_post_faqs/migration.sql
prisma/migrations/20261205090000_class_sessions/migration.sql
prisma/migrations/20261206090000_student_requests/migration.sql
prisma/migrations/20261210090000_qr_payments/migration.sql
prisma/migrations/migration_lock.toml
prisma/schema.prisma
prisma/seed.ts
public/logo-512.png
public/logo.png
public/pay/batchwise-qr.jpg
public/pay/demo-qr.svg
scripts/db-setup.sql
scripts/e2e-marketplace.ts
scripts/worker.ts
src/app/(auth)/forgot-password/page.tsx
src/app/(auth)/layout.tsx
src/app/(auth)/login/page.tsx
src/app/(auth)/reset-password/[token]/page.tsx
src/app/(auth)/signup/page.tsx
src/app/(auth)/signup/student/page.tsx
src/app/(auth)/signup/teacher/page.tsx
src/app/(auth)/teach/page.tsx
src/app/account/page.tsx
src/app/admin/affiliates/page.tsx
src/app/admin/audit/page.tsx
src/app/admin/error.tsx
src/app/admin/layout.tsx
src/app/admin/loading.tsx
src/app/admin/page.tsx
src/app/admin/settings/page.tsx
src/app/affiliate/layout.tsx
src/app/affiliate/page.tsx
src/app/affiliates/page.tsx
src/app/api/admin/bootstrap/route.ts
src/app/api/cron/tick/route.ts
src/app/api/files/[...path]/route.ts
src/app/api/upload/route.ts
src/app/apple-icon.png
src/app/classes/[id]/page.tsx
src/app/classes/page.tsx
src/app/favicon.ico
src/app/globals.css
src/app/icon.png
src/app/layout.tsx
src/app/learn/calendar/page.tsx
src/app/learn/chats/[id]/page.tsx
src/app/learn/layout.tsx
src/app/learn/page.tsx
src/app/learn/requests/page.tsx
src/app/meet/[id]/page.tsx
src/app/not-found.tsx
src/app/page.tsx
src/app/pricing/page.tsx
src/app/r/[code]/route.ts
src/app/t/calendar/page.tsx
src/app/t/chats/[id]/page.tsx
src/app/t/chats/page.tsx
src/app/t/earnings/page.tsx
src/app/t/layout.tsx
src/app/t/page.tsx
src/app/t/posts/page.tsx
src/app/t/profile/page.tsx
src/app/t/requests/page.tsx
src/components/admin/dialogs.tsx
src/components/app/filters.tsx
src/components/app/form.tsx
src/components/app/image-upload.tsx
src/components/app/page.tsx
src/components/app/providers.tsx
src/components/app/shell.tsx
src/components/app/states.tsx
src/components/app/use-action.ts
src/components/auth/account-forms.tsx
src/components/auth/forms.tsx
src/components/market/admin-actions.tsx
src/components/market/affiliate.tsx
src/components/market/calendar.tsx
src/components/market/chat.tsx
src/components/market/payments.tsx
src/components/market/plan-cards.tsx
src/components/market/post-actions.tsx
src/components/market/public-header.tsx
src/components/market/requests.tsx
src/components/market/signup-forms.tsx
src/components/market/students.tsx
src/components/market/teacher-forms.tsx
src/components/market/timetable.ts
src/components/ui/avatar.tsx
src/components/ui/badge.tsx
src/components/ui/button.tsx
src/components/ui/card.tsx
src/components/ui/dialog.tsx
src/components/ui/dropdown-menu.tsx
src/components/ui/input.tsx
src/components/ui/label.tsx
src/components/ui/misc.tsx
src/components/ui/table.tsx
src/lib/faq.ts
src/lib/marketplace.ts
src/lib/schedule.ts
src/lib/utils.ts
src/middleware.ts
src/server/actions/admin.ts
src/server/actions/affiliate.ts
src/server/actions/auth.ts
src/server/actions/market.ts
src/server/affiliates/service.ts
src/server/audit.ts
src/server/context.ts
src/server/crypto.ts
src/server/db.ts
src/server/errors.ts
src/server/jobs/tick.ts
src/server/marketplace/ai.ts
src/server/marketplace/pages.ts
src/server/marketplace/payments.ts
src/server/marketplace/post-link.ts
src/server/marketplace/requests.ts
src/server/marketplace/service.ts
src/server/marketplace/sessions.ts
src/server/notify/adapters.ts
src/server/notify/dispatcher.ts
src/server/notify/enqueue.ts
src/server/notify/templates.ts
src/server/rate-limit.ts
src/server/seed/demo.ts
src/server/services/auth.ts
src/server/storage.ts
src/server/web/action.ts
src/server/web/nav.ts
src/server/web/present.ts
src/server/web/session.ts
tailwind.config.ts
tsconfig.json
vercel.json
```
