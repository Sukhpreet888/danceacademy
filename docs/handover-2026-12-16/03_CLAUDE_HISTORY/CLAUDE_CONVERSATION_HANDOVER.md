# Claude conversation handover

## About this record
- **Access:** the full transcript of the building session (28 Nov – 16 Dec 2026, two transcript files, several context compactions) was accessible when this was written.
- **User messages:** reproduced **verbatim** in `ORIGINAL_REQUIREMENTS.md` (36 messages).
- **Claude's replies:** summarised below. They are **condensed summaries, not transcripts**.
- **Cannot be carried over:** the conversation itself cannot be moved to a new Claude account.

## Who the user is and how they work
- **Role:** the account owner and product owner. Non-technical instructions, short messages, sometimes with screenshots.
- **Approvals:** expects Claude to build, test, deploy and report. Approves risky database steps with "go ahead".
- **Infrastructure:** owns the GitHub account `Sukhpreet888`, a Supabase org and a Vercel team. They add secrets themselves.
- **Payments:** the platform UPI QR is theirs (payee SUKHPREET KAUR).

## Conversation timeline (summary of Claude's replies)
1. **28 Nov, original spec.** Claude built the multi-tenant organisation SaaS ("Batchwise") with RLS and tests. The new-repo push failed, so the code went to `danceacademy`. Deployed to Vercel with schema `batchwise` in the existing Supabase project, and loaded demo data with a one-time bootstrap.
   - The user asked for the admin login; Claude gave `admin@batchwise.app` / `Admin@123`.
   - The user reported the super admin login wasn't working. The cause was that no seed data existed yet; the bootstrap fixed it.
2. **28 Nov.** Claude fixed the enrol form and explained where to cancel a class day. Gave the student login link. Added creating a student login inside the enrol window.
3. **01 Dec.**
   - Claude started on email delivery; the user said "leave this".
   - Built the teacher marketplace (posts, chat assistant, ₹200 plan with 200 chats, ₹100 fee split 30/70, admin ledger) and gave the chat links.
   - Added "Post a class".
   - Added staff password management and viewable student passwords.
   - Diagnosed "assistant not turned on" as the missing `ANTHROPIC_API_KEY` and gave the steps to add it in Vercel.
4. **02 Dec.**
   - Removed teacher-set passwords; students sign up themselves.
   - Removed the organisation system, and added the yearly plan and affiliates. The site was briefly broken until the user approved the DB migration with "go ahead".
   - Affiliates changed to 20% with no limit.
   - Built quick questions instead of requiring the AI key.
5. **03 Dec.**
   - Fee wording changed to "₹100 per class".
   - Built the calendar with Jitsi rooms, the "My posts" label, weekly timetables and adding students.
   - The add-student dropdown went from own students to all students.
   - Built Posts by students.
   - Confirmed that student-link sign-ups appear in the dropdown.
6. **10 Dec.**
   - QR payments: platform QR for subscriptions with admin approval, teacher QR for fees, affiliate crediting.
   - The QR became mandatory.
   - Added the favicon. The user interrupted the logo swap, then asked for the full rebrand to Nexora Tutors with the new logo and tagline. Done.
7. **16 Dec.** The user requested this migration package. Claude produced it read-only, with no production changes.

## Where work stopped
- **Status:** all requested work is complete and deployed. HEAD is `e6feb87`, and the deployment is READY.
- **Open items:** nothing is in progress. Items are open only if the user wants them; see `07_PENDING_WORK`.

## Open offers the user never answered
- Free enrolment for students a teacher adds
- Limiting live sessions to paid students
- Rewording the leftover "AI chats" marketing text
- Embedded video (JaaS or Daily)
- Connecting a custom domain for Nexora Tutors
- Deleting the unused `STUDENT_PASSWORD_KEY` from Vercel (suggested 02 Dec)

## Facts the next Claude must keep in mind
- Don't touch non-`batchwise` schemas in the Supabase project.
- The Super Admin email is `admin@batchwise.app`. The README lists demo passwords publicly, and the repo is public.
- Production has real users (at least one real student sign-up) mixed with demo accounts. **Never run the seed or reset against production.**
- Nisha Kulkarni is the only live teacher. She has no QR yet, so students can't join her class.
- Tests: `npm run test:market`, 27 checks. Clear `rate_limits` before re-running.
- Always say what was verified locally and what was verified on the live site.
