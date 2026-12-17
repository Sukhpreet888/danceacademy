# Important decisions

Each entry gives the decision, who made it, and why. "User" means the account owner's explicit instruction; "Claude" means an implementation choice that was reported to the user and not objected to.

## Product direction
1. **Marketplace only; the organisation system is removed** (User, 02 Dec). The original multi-tenant academy SaaS was dropped. Production organisation data (4 orgs, 85 students) was deleted after the user said "go ahead". **Don't reintroduce organisations** unless asked.
2. **Students create their own logins; teachers never set or see student passwords** (User, 02 Dec). This reversed the 01 Dec features. It is also why teachers can't create student accounts when adding someone to a class.
3. **Chatbot = predefined questions and answers, with no API key needed** (User, 02 Dec). The AI code remains but is optional and off in production.
4. **Rebrand to Nexora Tutors, "Where Tutors Meet Learners."** (User, 10 Dec). The admin email `admin@batchwise.app` and the internal names were deliberately left unchanged so the login keeps working.

## Money
5. **Prices** (User, 01–02 Dec): teacher ₹200 a month for 200 chats; student ₹100 per class; split ₹30 platform / ₹70 teacher. Yearly at ₹2,000 ("2 months free") was Claude's plan in answer to "plan out subscription plans".
6. **Affiliates earn 20% of every subscription from teachers they referred, with no time limit** (User, 02 Dec). The interpretation was confirmed in chat. Commission is paid only while the affiliate is approved, with no self-referral (Claude).
7. **Payments via UPI QR plus screenshot, with manual approval; no payment gateway** (User, 10 Dec). The platform QR is the user's own (`sukhpreet08@ptaxis`, SUKHPREET KAUR). Approving a subscription credits the affiliate.
8. **Class fees go straight to the teacher's QR; the platform's ₹30 is netted from the teacher's balance** (Claude, 10 Dec, reported).
9. **The teacher QR is mandatory** (User, 10 Dec). It can't be removed once set, and demo teachers get a placeholder so test payments don't go to the owner's real QR (Claude).
10. **Teacher-added students are charged the normal ₹100 (DUE)** so the platform share isn't skipped (Claude, 03 Dec). Making this free was offered; the user didn't respond.
11. **Unpaid students can still join live sessions** (Claude, 03 Dec). Restricting this was offered as a one-line change.

## Features and UX
12. **"My posts"** label (User). **"₹100 per class."** fee wording (User).
13. **The add-student dropdown shows all platform students** (User, 03 Dec). Privacy mitigations by Claude: masked emails; teachers see students' names in requests as first name plus last initial.
14. **Jitsi Meet (free, no key) for video**, opening in a new tab (Claude, 03 Dec). An embedded or paid provider was offered.
15. **Email not configured** (User: "leave this", 01 Dec).

## Infrastructure
16. **Repo `Sukhpreet888/danceacademy`** was used because a new repo couldn't be created with the token available (28 Nov). The user said "connect it to the danceacademy repository".
17. **Supabase: shared project, schema `batchwise`.** The free plan blocked a new project. Other schemas in the project belong to other apps.
18. **Custom auth plus Postgres RLS** through `app.user_id` and `app.platform` settings, with the non-owner runtime role `batchwise_app` (Claude, original architecture).
19. **Files stored in Postgres** (`STORAGE_PROVIDER=database`) so no storage bucket is needed. Payment proofs are always stored in the DB and kept private.
20. **Vercel Hobby, so the cron runs once a day** (02:30 UTC). The region is Seoul (`icn1`), next to the database.
21. **Production migrations are applied through the Supabase MCP `apply_migration`**, not `prisma migrate deploy`. Production has no `_prisma_migrations` table.

## Working rules the user established
- Never ask the user to paste secrets into chat. The user adds secrets in the Vercel dashboard.
- Push to `main`; Vercel auto-deploys.
- Report plainly what was and wasn't verified (local browser vs. live site).
