---
name: finish-feature
description: Finish an Asciimancer roadmap feature - run the full definition of done, update the docs and PLAN.md status, and propose the conventional commit. Use when a feature from PLAN.md works and is ready to wrap up.
---

# Finish a roadmap feature

1. Run `npm run verify` and fix anything it reports (see the `verify` skill).
2. Check the feature's **Done when** list in its PLAN.md section (`npm run plan` gives the
   line range). Each item must be met, or reported to the user as not met.
3. Docs, only the parts that changed:
   - README "Behaviour to know": what users will notice.
   - AGENTS.md: new scripts (add a row to the command table), workflows or architecture rules.
   - SPEC.md: product decisions.
4. Set the PLAN.md section to `Status: done`, in the same commit as the feature.
5. Report to the user: what changed, how it was verified, what wasn't verified (e.g. real
   devices), and how to try it. Propose a Conventional Commit message (AGENTS.md "Git: commit
   rules"; scope from the source folder). **Don't commit or push until the user says so.**
The pre-commit hook blocks text from the user's private campaign maps. If it fires, remove the
text; never bypass it with `--no-verify`.
