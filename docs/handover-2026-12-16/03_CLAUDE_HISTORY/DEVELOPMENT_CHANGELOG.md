# Development changelog

**Sources:** git history (25 commits, all on `main`, all authored by Claude) and the session transcripts. Times are UTC. The user's own words are in `ORIGINAL_REQUIREMENTS.md`.

## 2026-11-28: Initial build (organisation SaaS)
| Commit | Change | Triggered by |
|---|---|---|
| c9f0712 | First build of "Batchwise", a multi-tenant organisation SaaS. It had organisations, services, batches, students, staff roles, attendance, recurring schedules with cancel/reschedule, demo bookings, a fees ledger with PDF receipts, notifications (email/SMS/WhatsApp adapters), audit logs, a student portal, Postgres RLS, and e2e tests. | The original spec |
| — | GitHub repo creation failed (invalid token for repo creation). The code went into the existing `Sukhpreet888/danceacademy` instead. | "commit this and push to a new GitHub repo" → "connect it to the danceacademy repository" |
| f831024 | Prepared for Vercel and Supabase: database storage adapter, cron route, pooler config. The Supabase free plan blocked a new project, so schema `batchwise` was created inside the existing shared project. The Vercel Hobby plan limits cron to once a day. | "deploy it to Vercel with Supabase" |
| e8d5833 | One-time demo bootstrap through GET plus a token. Seed data was loaded, then the endpoint was disabled (`ALLOW_DEMO_BOOTSTRAP=false`, token rotated). | Super admin login not working (no data yet) |
| 5ca9401 | Fixed the enrol form (it had no student field) and added visible cancel/reschedule for each class day. | "correct the student enrol form…" |
| 3a1b6e5 | The enrol window can create the student's portal login. | "Give me an option to create student login credentials…" |

## 2026-12-01: Marketplace is born
| Commit | Change | Triggered by |
|---|---|---|
| 4b8d96f | Login details emailed to students automatically. SMTP setup was **dropped** at the user's request ("leave this"), so production stays on `EMAIL_PROVIDER=log`. | "set up email…" |
| 4c6bcb8 | **Teacher marketplace:** teacher sign-up, class posts, per-post chat with a Claude assistant (200 chats a month for ₹200), ₹100 class fee split 30/70, admin ledger and payouts. | The marketplace request |
| 18a9c80 | "Post a class" button on `/classes` | User request |
| 258e7af | Staff manage student portal passwords | User request |
| d671b5b | Edit login in Edit student; staff can view student passwords (encrypted with `STUDENT_PASSWORD_KEY`) | User request |
| b428e8f | Clear "assistant not set up" notices. The real cause was the missing `ANTHROPIC_API_KEY`. | "fix the assistant not turned on issue" |

## 2026-12-02: Pivot to marketplace-only
| Commit | Change | Triggered by |
|---|---|---|
| 9e11a02 | Students create their own login (academy login page, matched by email and phone). Staff-set passwords removed. | User request |
| c495788 | **The organisation system was removed entirely** (10.6k lines deleted). Added the yearly plan (₹2,000) and the affiliate programme (20% for 12 months at first). The production migration permanently deleted 4 organisations and 85 students; the user approved with "go ahead". | "Add a feature for the people to become an affiliate … remove the organisation system" |
| 18542ed | Affiliates: 20% of every subscription with no time limit | "change affiliate program to 20%…" |
| b6d6ee1 | Quick questions: teacher-written Q&A buttons, no AI key needed | "is there any other way for chat bot instead of key…" |

## 2026-12-03: Classes and calendar
| Commit | Change |
|---|---|
| 3562248 | Fee FAQ answer changed to "₹100 per class." |
| 605cbaf | Teacher and student calendars, with a Jitsi video room per session |
| a83b2ba | "My posts" label, weekly timetable when creating a post, teachers add students to a class |
| 220a9e0 | Add-student dropdown of the teacher's own students |
| 12221d4 | Posts by students (requirements) and teacher replies |
| 6aeb98c | Dropdown lists every student on the platform |
| (no commit) | "allow the students registered with the student link to the dropdown". Already covered by 6aeb98c; confirmed against the live DB. |

## 2026-12-10: Payments and brand
| Commit | Change |
|---|---|
| d2e1e4e | QR payments. Teachers pay the subscription to the platform QR and upload a screenshot for Super Admin approval; the affiliate is credited on approval. Teachers have their own QR for class fees; the student uploads proof and the teacher confirms. Proof files are private. Migration `qr_payments`. |
| ac7d672 | The teacher QR is mandatory to publish, enrol or be joined. Demo teachers get a placeholder QR. |
| 01e5943 | Favicon and apple-icon from the user's logo |
| e6feb87 | Rebrand to **Nexora Tutors**: new dark logo, tagline, name replaced in all user-visible text, Jitsi rooms renamed `NexoraTutors-…` |

## 2026-12-16: Handover
No code changes. This migration package was produced read-only.

## Production database migrations (Supabase `list_migrations`, batchwise-related)
`20261128153755 batchwise_init` · `20261128153834 batchwise_rls_constraints` · `20261201161605 batchwise_teacher_marketplace` · `20261201173934 batchwise_student_logins_permission` · `20261201182605 batchwise_student_viewable_password` · `20261202180734 marketplace_only` · `20261202184125 post_faqs` · `20261203091919 class_sessions` · `20261203094550 student_requests` · `20261210115512 qr_payments`

Why the local migrations don't map one-to-one: production migrations were applied by hand through the Supabase MCP, with different names, and some local steps were combined. In particular, the `stored_files` table and the `remove_staff_student_logins` changes have no separate production migration entry. The exact grouping isn't recorded in the migration list.

**What matters:** a read-only check on 16 Dec showed the production schema matches the local schema built from all 12 Prisma migrations. Both have the same 22 tables, 242 columns, 34 policies and 2 functions.
