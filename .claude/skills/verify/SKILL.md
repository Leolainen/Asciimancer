---
name: verify
description: Check Asciimancer changes with the right scripts (typecheck, tests, build, e2e, shots, PDF previews) and report the result. Use after changing code, before saying something works, and before committing.
---

# Verify a change

1. Run `npm run verify`. It looks at the changed files (vs the last commit, plus untracked)
   and runs only the steps they need, cheapest first:
   private-text check → `check` (typecheck, tests, build) → `e2e` → PDF previews → `shots`.
   - Work already committed but not pushed? Use `npm run verify -- --base origin/master`.
   - Unsure what it will run? `npm run verify -- --dry`.
   - Before a release-sized change or when in doubt: `npm run verify -- --all`.
2. On failure, read only the failing step's output (the scripts print details only on
   failure). e2e failures name a screenshot in `.artifacts/e2e/`; open that one image.
3. If `shots` ran, look at `.artifacts/shots/contact.png` (one image) before calling
   rendering done. If PDFs were previewed, look at their contact sheets the same way.
4. Report honestly: what ran, what passed, and anything not checked in a real browser or on
   a real device.

Don't run the underlying commands by hand when `verify` covers them, and don't start a dev
server: the scripts start their own.
