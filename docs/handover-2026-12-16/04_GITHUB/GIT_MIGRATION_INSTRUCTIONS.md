# Git migration instructions

## The usual case: keep the same repo (recommended)
You don't need to migrate anything. The repo belongs to the GitHub account `Sukhpreet888`, not to Claude. In the new Claude account:
1. Connect GitHub (Settings → Connectors, or the Claude Code on the web setup) and grant the Claude GitHub App access to `Sukhpreet888/danceacademy`.
2. Start a Claude Code session on that repo, branch `main`.
3. Check the latest commit:

```bash
git log --oneline -1
```

It should show `e6feb87` or a newer commit.

## Restore from this package, if the repo were ever lost
`01_SOURCE_CODE` is the tree at `e6feb87`, without git history.

```bash
cd 01_SOURCE_CODE && git init -b main && git add -A && git commit -m "Restore Nexora Tutors at e6feb87"
```

```bash
git remote add origin https://github.com/<owner>/<new-repo>.git && git push -u origin main
```

After that, reconnect the Vercel project to the new repo: Vercel → Project → Settings → Git.

## Moving to a new repo name or owner, keeping the history (optional)
- **GitHub transfer:** GitHub → repo → Settings → Rename, or Transfer ownership. GitHub redirects the old URL.
- **After a transfer:** re-check the Vercel Git connection and the Claude GitHub App access.
- **Never delete branches or history.** There is only `main`.

## Rules for the new Claude
- Commit and push only when the user asks or the task clearly implies it. The previous workflow was: test, build, commit to `main`, push, and Vercel deploys.
- Never commit `.env`, `storage/`, or secrets.
- Don't put model identifiers in commit messages.
