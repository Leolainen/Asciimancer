---
name: next-feature
description: Start the next feature from the Asciimancer roadmap (PLAN.md). Use when the user says to start, continue or pick up the next feature, or names a feature from PLAN.md.
---

# Start the next roadmap feature

1. Run `npm run plan`. It prints each feature's status and the line range of the next one
   (or of the one the user named). Read **only that section**: `sed -n 'A,Bp' PLAN.md`.
   Don't read the whole of PLAN.md, SPEC.md or AGENTS.md; grep them for what you need.
2. If the status is already `in progress`, read `git status` / `git diff --stat` to see what
   was done, and continue from there instead of starting over.
3. Ask the user the section's **open questions** in one go (AskUserQuestion, with the plan's
   suggestion as the first, recommended option). Skip questions already answered under
   *Decisions*.
4. Record the answers: under a `**Decisions (user):**` line in the PLAN.md section, and as a
   short bullet in SPEC.md's "After v1" list if it is a product decision.
5. Set the section's line to `Status: in progress`.
6. Build the section's **Scripts to add first**, then the feature. Follow AGENTS.md
   conventions. Use `npm run verify` while working (see the `verify` skill).
7. When it works, use the `finish-feature` skill.

Repeating a manual step (a throwaway browser snippet, opening files to check values)? Turn it
into a script or an e2e flow and add it to the AGENTS.md command table.
