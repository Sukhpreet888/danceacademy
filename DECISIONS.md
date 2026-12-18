# Decisions

"User" = the owner's explicit instruction; "Claude" = an implementation choice reported to the user and not objected to. Add new decisions at the bottom with a date. Original record: `docs/handover-2026-12-16/03_CLAUDE_HISTORY/IMPORTANT_DECISIONS.md`.

## Product
1. **Marketplace only; organisation/academy system removed** (User, 02 Dec). Don't reintroduce it.
2. **Students create their own logins; teachers never set or see student passwords** (User, 02 Dec).
3. **Chatbot = teacher-written quick questions; AI optional and off** (User, 02 Dec).
4. **Rebrand to Nexora Tutors, "Where Tutors Meet Learners."** (User, 10 Dec). Internal `batchwise` names and `admin@batchwise.app` kept so nothing breaks.

## Money
5. **Prices:** ₹200/month (200 chats), ₹2,000/year (Claude's plan), ₹100 per class, split ₹30/₹70 (User).
6. **Affiliates: 20% of every subscription, no time limit** (User); only while approved, no self-referral (Claude).
7. **UPI QR + screenshot + manual approval, no gateway** (User, 10 Dec). Platform QR is the owner's own.
8. **Class fees go to the teacher's QR; platform ₹30 netted from the teacher balance** (Claude, 10 Dec).
9. **Teacher QR mandatory, replaceable but not removable** (User, 10 Dec); demo teachers use a placeholder QR (Claude).
10. ~~Teacher-added students pay the normal ₹100~~ (Claude, 03 Dec). **Replaced 17 Dec: teacher-added students join free** (see 24).
11. **Unpaid students can still join live sessions** (Claude, 03 Dec; restriction offered, unanswered).

## Features / UX
12. "My posts" label; fee answer "₹100 per class." (User).
13. Add-student dropdown shows all platform students, masked emails; request authors shown as first name + last initial (User + Claude).
14. Jitsi Meet (free) in a new tab (Claude).
15. Email not configured (User: "leave this", 01 Dec).

## Infrastructure
16. Repo `Sukhpreet888/danceacademy` reused (a new repo couldn't be created, 28 Nov).
17. Shared Supabase project, schema `batchwise` (free plan blocked a new project).
18. Custom auth + Postgres RLS via `app.user_id` / `app.platform`, runtime role `batchwise_app`.
19. Files stored in Postgres; payment proofs always private in the DB.
20. Vercel Hobby → cron once a day; region Seoul next to the DB.
21. Production migrations via Supabase MCP `apply_migration`, never `prisma migrate deploy`.

## Working rules
- Never ask for secrets in chat; the user adds them in Vercel.
- Push to `main` = deploy; DB migration before dependent code.
- Report what was verified locally vs live.

## 2026-12-17 (takeover)
22. **No deploy without explicit approval** (User, takeover instructions). Even doc-only commits to `main` trigger a production deploy, so they wait for approval too.
23. **Project memory lives in the repo root** (`CLAUDE.md`, `PROJECT_CONTEXT.md`, `DEVELOPMENT_CHANGELOG.md`, `PENDING_WORK.md`, `DECISIONS.md`); the original handover package is preserved unchanged in `docs/handover-2026-12-16/` (User, takeover instructions).
24. **D1: students a teacher adds join free** (User, 17 Dec). Recorded as WAIVED and marked by the teacher, so the platform gets no ₹30 on them; the teacher can remove them. Self-joins still pay ₹100. The teacher still needs a QR to add students (kept from decision 9).
25. **Demo accounts left as they are** (User, 17 Dec): the 5 demo accounts in production keep their public demo passwords; only the Super Admin password should be changed by the user.
26. **Redesign** (User, 17 Dec): chats, quick questions, the AI assistant and Posts by students are removed (data kept in the DB). New flow: teacher profile with subjects, boards, 1-hour weekly slots and batch size; student sign-up with phone, email, parent's phone and email OTP via Gmail; student picks one subject, a board and a slot, sees up to 5 matching teachers, and gets 3 demos for that subject, each counted automatically after its time. After-demo flow undecided. Class posts, the ₹100 fee, calendar, subscriptions and affiliates are kept.
27. **Teacher availability = weekly 1-hour slots, 6 am–10 pm IST** (17 Dec, redesign step 2). Stored as weekday + start hour in `teacher_slots`. Subjects come from a fixed list the Super Admin can edit (old free-text subjects on existing profiles stay); boards are a fixed list (CBSE, ICSE, State Board, IB, IGCSE); batch size 1–100. Profiles of suspended teachers are not public.
28. **Student email code only when email sending works** (17 Dec, redesign step 3). With `EMAIL_PROVIDER=smtp` (Gmail) the code is required; without it students sign up directly, so live sign-up never breaks while Gmail isn't set up. Code: 6 digits, 10 minutes, 5 wrong tries, 5 sends an hour; stored hashed. Phones are Indian mobiles stored as `+91XXXXXXXXXX`; only the Super Admin sees them (admin Students tab). Existing students are not asked for a code. Teacher sign-up unchanged.
29. **Demo rules** (17 Dec, redesign step 4, from the user's answers plus these defaults): 3 demos per student for their one subject, counted automatically once the demo hour has passed; subject locked after choosing, board and time changeable; up to 5 teachers shown, filtered by subject + board + slot + active subscription, shuffled once a day per student; at most 3 booked at a time, one demo per teacher, each in a different week; teacher's batch size caps demos at the same hour; cancelling before the start (by either side) gives the demo back; demos are free (no ₹100 fee); room opens like live classes (student 15 min, teacher 60 min before).
30. **No platform share on class fees** (User, 17 Dec): the teacher keeps the full ₹100 on every new class fee; the platform earns from subscriptions (and affiliates from those). Old fee rows keep their stored ₹30/₹70.
31. **After the demos: one teacher, final** (User, 17 Dec): only after all 3 demos, chosen from those teachers; weekly classes at the student's slot, ₹100 each paid before the class (to the teacher's QR, teacher confirms; the student may join once the screenshot is sent); unpaid classes that end are "missed", not charged; batch size limits students per teacher per slot; one shared room per teacher + slot. Only the Super Admin could change a choice (no UI yet).
32. **Class 1–12** (User, 17 Dec: students pick a grade/class): teachers list the classes they teach; matching requires the student's class; teachers with no classes ticked aren't shown. Students who chose before are asked for their class. `EMAIL_PROVIDER=gmail` accepted as `smtp`.
33. **Subject can be changed** (User, 17 Dec: "allow child to change the subject"; replaces the subject lock in #29): one subject at a time; 3 demos per subject; change allowed until a teacher is chosen and not while a demo is booked; a subject with its 3 demos done keeps those demos' class, board and time.
34. **Student join window 5 minutes** (User, 17 Dec) for demos and weekly classes; teacher stays 1 hour; old class posts keep 15 minutes.
35. **Teacher's own video link** (User, 17 Dec): one link per teacher (Zoom suggested, any https link accepted), used for all their demos, weekly classes and class posts; a per-session link on a class post still wins; empty = built-in Jitsi room. Handed out only via Join (same time/payment rules).
36. **Subject requests and ₹99 demo fee** (User, 18 Dec; replaces #33's free subject change): a child adds each subject as its own request (subject fixed; class/board/time changeable until demos done or teacher chosen); every request costs ₹99 for its 3 demos, paid to the platform UPI QR and approved by the Super Admin before booking; one teacher and one weekly time per subject. Requests that already had demos before this were waived.
37. **Class posts and the class marketplace removed** (User, 18 Dec: "remove the posts and marketplace"): students find tutors only through subject requests → demos → chosen teacher. Pages, nav items and calendar entries for posts are gone; old URLs redirect. The data (posts, enrolments, sessions) and the server code stay, unused, so nothing is lost; the admin "Class fees" tab keeps showing old records.
38. **Same-day demo booking** (User, 18 Dec, "for one time demo check"): no minimum notice; a demo slot stays bookable until 50 minutes after it starts (`DEMOS.lateBookMin`), so the student can join at once. Replaces the 2-hour notice. Easy to restore if the user wants notice again after testing.
39. **Full teachers make way on the demo list** (User, 18 Dec): the 5 teachers shown are, first, those the student already booked, then those free on the student's next demo date; teachers full on that date only fill remaining places.
40. **New look** (User, 18 Dec, from two reference pictures): floating rounded menu with a dark pill for the current page, grey page background, coloured subject/stat cards, two-column student and teacher dashboards, gradient home page with a subject + class search bar. Current Nexora colours kept (user's choice). Layout only; no feature removed.
41. **Classes Monday to Friday** (User, 18 Dec): after choosing a teacher, 5 classes a week (Mon–Fri) at the student's time, ₹100 each paid before each class (user's choice over a weekly ₹500). The picked day is for demos only. Batches and subject clashes are by hour. Teachers whose slots don't cover all 5 days can cancel single classes (student is told).
42. **Own class room on Daily.co** (User, 18 Dec): chosen over self-hosting (not possible on Vercel) and over Zoom/Jitsi (no automatic end or recording control). Room per demo / per batch class time; `exp` + `eject_at_room_exp` end it at 45 / 60 minutes; cloud recording started by the student's pass; recordings watched through `/api/recordings/[id]` after a membership check (Super Admin: all). Switched on by `DAILY_API_KEY`; without it the old Zoom/Jitsi behaviour stays. Demos are 45 minutes; join closes at the end time.
43. **Per-slot meeting links** (User, 18 Dec): the teacher can set a link per weekly slot; Join order is slot link → Nexora class room (if switched on) → teacher's general Zoom link → Jitsi. Slot-link classes are not recorded or auto-ended (user's choice).
44. **Join window 5 minutes for everyone** (User, 18 Dec): teachers too (was 60 min). **Slots 6 am–12 am** (10–11 pm and 11 pm–12 am added). **One demo per teacher kept** (user's choice); known teachers don't count toward the 5 shown.
45. **Separate Super Admin sign-in** (User, 18 Dec): Super Admins sign in only at `/superadminlogin`; `/login` refuses them and the Super Admin page refuses everyone else, both with the same "Invalid email or password" message (no hint which accounts are admins); refused tries are written to the audit log (`auth.login_wrong_page`). Signed-out visits to `/admin` and Super Admin log-out go to `/superadminlogin`. Forgot password still works for the Super Admin (it never signs anyone in). Sessions started before the change stay signed in until they log out or expire.
