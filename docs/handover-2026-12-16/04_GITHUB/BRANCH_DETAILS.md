# Branch details

| Branch | Purpose | Status |
|---|---|---|
| `main` | The only branch, and the production branch. Vercel deploys every push to production. | Up to date at `e6feb87` |

- **Feature branches:** none were used. Every change was committed straight to `main` after local tests and a build, then pushed. That push was the deploy.
- **Preview deployments:** none were used (the env vars are set for both Production and Preview).
- **Tags:** none.

**Suggestion for the future (optional, not done):**
- Work on a branch such as `claude/<topic>` and open a PR. Vercel creates a Preview deployment for it.
- Merge to `main` to release.
- Preview deployments use the **same production database**, because the env vars are shared. Don't test destructive flows on previews.
