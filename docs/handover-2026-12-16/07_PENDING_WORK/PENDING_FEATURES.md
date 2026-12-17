# Pending features

**Nothing is partly built.** Every user request has been implemented and deployed. The items below were **offered by Claude and never confirmed**, or are obvious follow-ups. **Ask the user before building any of them.**

| ID | Feature | Origin | Effort |
|---|---|---|---|
| D1 | Free enrolment for students added by the teacher (currently DUE ₹100) | Offered 03 Dec | S |
| D2 | Only PAID students can join live sessions | Offered 03 Dec | XS |
| D3 | Reword "AI chats" marketing and plan text if the AI is dropped for good | Offered 02 Dec | XS |
| D4 | Embedded video rooms (Jitsi JaaS or Daily.co, needs a key) | Offered 03 Dec | M |
| D5 | Custom domain for Nexora Tutors, then update `APP_URL` | Offered 10 Dec | XS (DNS by the user) |
| D6 | Email delivery via SMTP (reset links, notifications) | Paused by the user 01 Dec ("leave this") | S, plus SMTP credentials from the user |
| D7 | Turn on the AI assistant (`ANTHROPIC_API_KEY` in Vercel) | Optional since 02 Dec | XS (key from the user) |
| D8 | Remove unused env vars `STUDENT_PASSWORD_KEY`, `BOOTSTRAP_TOKEN` (maybe `SESSION_SECRET`) | Suggested 02 Dec | XS (the user does it in Vercel) |
