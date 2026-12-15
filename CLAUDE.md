# CLAUDE.md

@AGENTS.md

## Claude Code

For grading, prefer the skill in `skills/greenlitcode/SKILL.md`. It runs the same commands as `AGENTS.md` and adds a fresh helper agent for each judged run, which is what makes the consistency check meaningful. Use the same model for all of the helper runs.

## Changing this repository

- Work on a feature branch named `feature/<initials>-<description>`. Never commit to `main`.
- Run `npm test` before finishing. Tests must pass, and none of them may call the API.
- A change to a profile or a prompt can move grades. Re-run a repository you already have a report for, and say what changed.
- Every commit carries a `Signed-off-by` line (`git commit -s`), because the project uses the DCO.
- Keep project names out of code, profiles and the README. Examples use generic names.
