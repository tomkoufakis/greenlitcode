# CLAUDE.md

For grading, prefer the skill in `skills/ratemycode/SKILL.md`: it adds fresh helper agents per judged run. The steps below are the same commands.

This repository grades other repositories. When someone asks you to grade, score or review a repository with it, run the curated steps below. Do not make up your own checks, thresholds or grades.

## Where to read more

- `docs/COMMAND-LINE.md`: every option, the judge, before and after, PDF, configuration.
- `docs/PROFILES.md`: how grades are decided and how to write a profile.
- `docs/SYSTEMS.md`: grading several repositories as one system.

## Grading a repository

1. **Choose the profile from the repository's files** (read-only look at its file list). Combine profiles with commas.

   | If the repository has | Use |
   | --- | --- |
   | `package.json` with React, Vite or another web framework | `node-react` (add `--app-dir <folder>` if the app is in a sub-folder) |
   | `package.json` with no web framework (a command-line tool or library) | `node-tool` |
   | a `supabase/` folder with SQL migrations | add `supabase` |
   | `*.tf` files for AWS | `terraform-aws` |

   If nothing fits, say so and stop. Do not guess a profile.

2. **Ask where the reports should go**, then run the measurements. Reports are never written into the repository being graded.

   ```sh
   node src/cli.mjs repo --path <repo> --profile <profiles> --out <dir>
   ```

   Add `--run-checks` only if the user agrees to run the repository's own scripts (tests, `npm audit`, `terraform fmt`).

3. **Read `<dir>/<repo>-<date>.REPORT-CARD.md`** and report it. Numbers come only from that file and the `.scorecard.json` next to it. Never type a measured number yourself, and never change a grade.

4. **Judged areas** show as "Pending". Fill them only with the steps in "Judging" below, and only if the user agrees to the judging method.

## Judging

Judged areas (architecture, scalability and similar) are graded from bounded evidence, not from your general impression of the repository.

1. Write the prompts: `node src/cli.mjs judge --scorecard <json> --path <repo> --prompt-pack <dir>/pack`
2. For each area file in the pack, answer using only the System and User sections in that file. Do not read other files in the repository for this. Answer with the JSON the schema describes. Every finding must quote the evidence exactly.
3. Save the answers as `{ "<area id>": [ <answer> ] }` and run the measurement and the judging together, which writes one final report: `node src/cli.mjs repo --path <repo> --profile <profiles> --run-checks --answers <file> --out <dir>` (the same `--app-dir` as before). The number of runs is the number of answers per area.
4. If an answer is rejected, the report says why (a quote that does not appear, or too few findings). Fix the answer from the evidence in the pack and run it again. Do not weaken the checks.
5. Tell the user that a single answer has no consistency check, and that the grade is a draft, not a measurement.

If the user has an Anthropic API key, `--send` runs the judge directly with three runs per area. It sends excerpts of the repository to the API, so ask first.

## Changing this repository

- Work on a feature branch named `feature/tk-<description>`. Never commit to `main`.
- Run `npm test` before finishing. Tests must pass, and none of them may call the API.
- A change to a profile or a prompt can move grades. Re-run a repository you already have a report for, and say what changed.
- Commit messages are plain: no `Co-Authored-By` line unless the user asks.
- Keep project names out of code, profiles and the README. Examples use generic names.
