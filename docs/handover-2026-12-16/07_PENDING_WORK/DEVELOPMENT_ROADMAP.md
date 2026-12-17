# Development roadmap (proposed, prioritised)

This is Claude's recommended order. **The user hasn't approved it.** Confirm before starting anything.

## P0: Security and hygiene (do first; small)
1. **P0-1: change the Super Admin password.** Remove the demo credentials from `README.md`, or make the repo private.
2. **P0-2: decide what to do with the demo accounts in production** (seeded 28 Nov). Remove them or keep them, but don't touch real users (for example the real student sign-up). Get explicit user approval before deleting anything.
3. **P0-3: delete the unused secrets** in Vercel (`STUDENT_PASSWORD_KEY`, `BOOTSTRAP_TOKEN`).

## P1: Make the core money loop usable
1. **P1-1: get the live teacher(s) to add a QR (K1).** Optionally show the Super Admin a list of "teachers without QR".
2. **P1-2: email delivery (D6).** Password reset is otherwise admin-assisted.
3. **P1-3: decide on D1 and D2** (free teacher-added students; paid-only session access).

## P2: Product polish
1. **P2-1: custom domain plus `APP_URL` (D5).**
2. **P2-2: reword the AI marketing text (D3),** or enable the AI (D7).
3. **P2-3: README refresh** (Nexora branding, 27 tests).

## P3: Platform and tech debt
1. **P3-1: separate Preview database.**
2. **P3-2: remove the unused dependencies** (exceljs, pdf-lib, recharts) and the dead bootstrap route.
3. **P3-3: add an ESLint config.**
4. **P3-4: embedded video (D4).**
5. **P3-5: add FKs for the `*UserId` columns** (needs a data check first).
6. **P3-6: rename the internal identifiers** (package, schema, cookie) only if the user wants. This is high risk for little gain.

## Next immediate step for a new Claude
Verify the connections (checklist), run the tests locally, then ask the user which roadmap items to do. **Don't start changes on your own.**
