# Commit history

All 25 commits are on `main`, oldest first, in UTC. Author: Claude (the Claude Code session). Diff sizes come from `git log --shortstat`.

| Hash | Date | Message |
|---|---|---|
| c9f0712 | 2026-11-28 14:28 | Batchwise: multi-tenant SaaS for organisations, batches, students & classes |
| f831024 | 2026-11-28 15:35 | Prepare for Vercel + Supabase deployment |
| e8d5833 | 2026-11-28 16:08 | Bootstrap endpoint: allow a one-time GET with a dedicated token |
| 5ca9401 | 2026-11-28 18:03 | Fix enrolling from a batch page; add visible cancel/reschedule per class |
| 3a1b6e5 | 2026-11-28 18:30 | Enrol window: option to create student portal login credentials |
| 4b8d96f | 2026-12-01 15:22 | Email students their login details automatically; send emails immediately |
| 4c6bcb8 | 2026-12-01 16:16 | Add teacher marketplace: teacher sign-up, class posts, AI-assisted chats, fees and payouts |
| 18a9c80 | 2026-12-01 16:48 | Add "Post a class" to the class marketplace |
| 258e7af | 2026-12-01 17:39 | Let staff manage student portal passwords |
| d671b5b | 2026-12-01 18:31 | Edit student login details from the Edit student window; let staff view student passwords |
| b428e8f | 2026-12-01 18:43 | Say plainly when the class assistant isn't set up |
| 9e11a02 | 2026-12-02 15:00 | Students create their own portal login; remove staff-set passwords |
| c495788 | 2026-12-02 17:43 | Remove the organisation system; add yearly teacher plan and affiliate programme |
| 18542ed | 2026-12-02 18:06 | Affiliates: 20% of every subscription purchase by referred teachers, no time limit |
| b6d6ee1 | 2026-12-02 18:41 | Chat quick questions: teacher-written Q&A answered instantly, no AI key needed |
| 3562248 | 2026-12-03 07:51 | Quick question fee answer: '₹100 per class' |
| 605cbaf | 2026-12-03 09:19 | Live online classes: teacher and student calendars with a video room per session |
| a83b2ba | 2026-12-03 09:34 | Teacher portal: 'My posts', weekly class timetables, add students to a class |
| 220a9e0 | 2026-12-03 09:39 | Add-student dialog: dropdown of the teacher's own students |
| 12221d4 | 2026-12-03 09:45 | Posts by students: students post requirements, teachers reply with a class |
| 6aeb98c | 2026-12-03 09:48 | Add-student dropdown lists every student on the platform |
| d2e1e4e | 2026-12-10 11:55 | QR payments: subscription screenshots approved by Super Admin; teachers' own QR for class fees |
| ac7d672 | 2026-12-10 12:21 | Make the class-fee payment QR mandatory for teachers |
| 01e5943 | 2026-12-10 19:09 | Browser tab icon: use the new logo |
| e6feb87 | 2026-12-10 19:18 | Rebrand to Nexora Tutors with the new logo and tagline |

## Size of each commit
```
c9f0712 Batchwise: multi-tenant SaaS for organisations, batches, students & classes	 168 files changed, 24146 insertions(+)
f831024 Prepare for Vercel + Supabase deployment	 12 files changed, 356 insertions(+), 264 deletions(-)
e8d5833 Bootstrap endpoint: allow a one-time GET with a dedicated token	 1 file changed, 18 insertions(+), 5 deletions(-)
5ca9401 Fix enrolling from a batch page; add visible cancel/reschedule per class	 4 files changed, 65 insertions(+), 23 deletions(-)
3a1b6e5 Enrol window: option to create student portal login credentials	 8 files changed, 149 insertions(+), 14 deletions(-)
4b8d96f Email students their login details automatically; send emails immediately	 12 files changed, 151 insertions(+), 11 deletions(-)
4c6bcb8 Add teacher marketplace: teacher sign-up, class posts, AI-assisted chats, fees and payouts	 43 files changed, 2360 insertions(+), 15 deletions(-)
18a9c80 Add "Post a class" to the class marketplace	 8 files changed, 100 insertions(+), 19 deletions(-)
258e7af Let staff manage student portal passwords	 9 files changed, 169 insertions(+), 14 deletions(-)
d671b5b Edit student login details from the Edit student window; let staff view student passwords	 12 files changed, 273 insertions(+), 79 deletions(-)
b428e8f Say plainly when the class assistant isn't set up	 5 files changed, 26 insertions(+), 5 deletions(-)
9e11a02 Students create their own portal login; remove staff-set passwords	 20 files changed, 270 insertions(+), 508 deletions(-)
c495788 Remove the organisation system; add yearly teacher plan and affiliate programme	 154 files changed, 1621 insertions(+), 10666 deletions(-)
18542ed Affiliates: 20% of every subscription purchase by referred teachers, no time limit	 9 files changed, 24 insertions(+), 33 deletions(-)
b6d6ee1 Chat quick questions: teacher-written Q&A answered instantly, no AI key needed	 13 files changed, 217 insertions(+), 34 deletions(-)
3562248 Quick question fee answer: '₹100 per class'	 1 file changed, 1 insertion(+), 1 deletion(-)
605cbaf Live online classes: teacher and student calendars with a video room per session	 14 files changed, 558 insertions(+), 3 deletions(-)
a83b2ba Teacher portal: 'My posts', weekly class timetables, add students to a class	 12 files changed, 339 insertions(+), 41 deletions(-)
220a9e0 Add-student dialog: dropdown of the teacher's own students	 3 files changed, 69 insertions(+), 13 deletions(-)
12221d4 Posts by students: students post requirements, teachers reply with a class	 12 files changed, 488 insertions(+), 3 deletions(-)
6aeb98c Add-student dropdown lists every student on the platform	 3 files changed, 54 insertions(+), 19 deletions(-)
d2e1e4e QR payments: subscription screenshots approved by Super Admin; teachers' own QR for class fees	 23 files changed, 766 insertions(+), 71 deletions(-)
ac7d672 Make the class-fee payment QR mandatory for teachers	 11 files changed, 61 insertions(+), 19 deletions(-)
01e5943 Browser tab icon: use the new logo	 3 files changed, 0 insertions(+), 0 deletions(-)
e6feb87 Rebrand to Nexora Tutors with the new logo and tagline	 33 files changed, 54 insertions(+), 48 deletions(-)
```

For the story behind each commit, see `03_CLAUDE_HISTORY/DEVELOPMENT_CHANGELOG.md`.
