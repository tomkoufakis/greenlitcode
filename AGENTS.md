# AGENTS.md

Instructions for any AI coding assistant asked to use this repository. (Claude Code users: the skill in `skills/greenlitcode/SKILL.md` runs these same steps and adds fresh helper agents for the judging. `CLAUDE.md` imports this file.)

This repository grades other repositories. When someone asks you to grade, score or review a repository with it, run the curated steps below. Do not make up your own checks, thresholds or grades. Speak plainly to the person you are helping: they may not be an engineer, so say "automatic tests" rather than jargon, and explain any term you have to use.

## Where to read more

- `docs/COMMAND-LINE.md`: every option, the judge, before and after, PDF, configuration.
- `docs/PROFILES.md`: how grades are decided and how to write a profile.
- `docs/SYSTEMS.md`: grading several repositories as one system.

## Grading a repository

Run every command from this repository's folder. It needs Node.js 22 or later and `git`.

1. **Choose the profile from the repository's files** (a read-only look at its file list, `git ls-files`). Combine profiles with commas.

   | If the repository has | Use |
   | --- | --- |
   | `package.json` with React, Vite or another web framework | `node-react` (add `--app-dir <folder>` if the app is in a sub-folder) |
   | `package.json` with a server framework and no browser app (Fastify, Express, Koa, Hono, NestJS: an API) | `node-api` (add `--app-dir <folder>` if the API is in a sub-folder) |
| `package.json` with no web framework (a command-line tool or library) | `node-tool` |
   | a `supabase/` folder with SQL migrations | add `supabase` |
   | `*.tf` files for AWS | `terraform-aws` |

   If nothing fits, say so plainly: greenlitcode can grade React and Vite web apps, Node.js APIs and tools, Supabase migrations and Terraform on AWS, and other languages such as C#, Python, Go and Java are not supported yet. Offer to open a "Support another kind of project" issue for them, and stop. Never pick a nearby profile to get a result: a profile that does not fit the code grades nothing, and the report says so.

2. **Ask whether there is an infrastructure repository for it.** Protections that live in Terraform (rate limits, alarms, separate environments) are credited only when it is given. Look at the folders next to the repository: any git repository with `*.tf` files in `git ls-files` is a candidate. Offer them, "none" and "another folder", and never guess. If one is chosen, add `--infra <folder>` to the `repo` and `judge` commands below, and offer to grade it on its own too, with the `terraform-aws` profile.

3. **Ask where the reports should go**, then run the measurements. Reports are never written into the repository being graded.

   ```sh
   node src/cli.mjs repo --path <repo> --profile <profiles> [--infra <folder>] --out <dir>
   ```

   If the report counts large copied-in or generated folders as the team's code (for example a vendored UI library), run again with `--exclude <globs>` and tell the person what you left out.

   Add `--run-checks` only if the person agrees to run the repository's own scripts (tests, `npm audit`, the build, `terraform fmt`). The build creates an output folder such as `dist` inside the repository.

4. **Read `<dir>/<repo>-<date>.REPORT-CARD.md`** and report it. If it opens with "Not graded: the profile does not fit this repository", tell the person what it says in plain words and stop; do not run the judge. Numbers come only from that file and the `.scorecard.json` next to it. Never type a measured number yourself, and never change a grade.

5. **Judged areas** show as "Pending". Fill them only with the steps in "Judging" below, and only if the person agrees to the judging method.

6. **Tell the person** the development stage first, then the overall grade and the areas below their bar (default B-), then the top steps from "Raising the grade", easiest first, with the effort and who does each. Say what was not checked or not graded, and why. State plainly that measured areas come from scripts and are repeatable, and judged areas are an AI's opinion from limited excerpts, checked for real quotes, and still a draft to review.

7. **Offer a PDF:** `node src/cli.mjs pdf --report <dir>/<repo>-<date>.REPORT-CARD.md --open`. It needs Microsoft Edge, Google Chrome or Chromium.

## Judging

Judged areas (architecture, scalability and similar) are graded from bounded evidence, not from your general impression of the repository.

1. Write the prompts: `node src/cli.mjs judge --scorecard <json> --path <repo> [--infra <folder>] --prompt-pack <dir>/pack`
2. For each area file in the pack, answer using only the System and User sections in that file. Do not read other files in the repository for this. Answer with the JSON the schema describes. Every finding must quote the evidence exactly. If you can start a fresh task or conversation for each run, do, and give it nothing but the pack file, so the runs are independent.
3. Save the answers as `{ "_meta": { "model": "<your model name>", "by": "<your tool>" }, "<area id>": [ <answer>, <answer>, <answer> ] }` and run the measurement and the judging together, which writes one final report: `node src/cli.mjs repo --path <repo> --profile <profiles> [--infra <folder>] --run-checks --answers <file> --out <dir>` (the same `--app-dir` and `--infra` as before). The number of runs is the number of answers per area. Three runs per area is the default; do not edit, merge or improve the answers.
4. If an answer is rejected, the report says why (a quote that does not appear, or a number that is not in the measurements). Fix the answer from the evidence in the pack and run it again, once. Do not weaken the checks. If it still fails, report the area as not graded.
5. If the runs for an area differ by more than one grade step, the report shows "Disputed". Say so and leave the decision to the person.
6. Tell the person that a single answer has no consistency check, and that the grade is a draft, not a measurement.

If the person has an Anthropic API key, `--send` runs the judge directly with three runs per area. It sends excerpts of the repository to the API, so ask first.

## Comparing two runs

If the output folder already holds an earlier `<repo>-<date>.scorecard.json` for the same repository, offer a progress report:

```sh
node src/cli.mjs compare --before <earlier>.scorecard.json --after <later>.scorecard.json --out <dir>
```

Report the stage and overall change, what got better or worse, and what is still to do, in the report's own words. A one-step change in a judged area is normal variation, not progress.

## Never

- Change the repository being graded, commit, or write anywhere except the output folder.
- Type a measured number or change a grade.
- Skip the tool's checks, or run commands other than those above.
- Send code anywhere other than to the person's own assistant session, unless they agree to `--send`.
