---
name: greenlitcode
description: Grade a code repository against a written rubric and give a prioritised list of fixes. Use when the user asks to score, grade, audit or review the engineering quality of a repository, or asks how their code stands against good engineering practice. Measurements come from scripts; judgments come from fresh helper agents whose quotes are checked by the tool.
---

# Scorecard

Grades a repository with the greenlitcode tool and reports what to fix first. The tool does the measuring and the checking. Your job is to ask the right questions, run its commands in order, and report what it produced. Do not invent checks, numbers or grades.

Speak plainly to the user. They may not be an engineer: say "automatic tests" or "the project's own checks", not jargon, and explain any term you have to use.

## 1. Find the tool and ask what it needs

1. **Find greenlitcode.** It is a folder with `src/cli.mjs`. Use `$GREENLITCODE_DIR` if set. Otherwise, if this skill's folder is a link (the installer makes one), the tool is two folders above the link's real location. Otherwise ask the user where it is cloned. It needs Node 22 or later and git (`node -v`). Run every command below from that folder.
2. **Which repository** to grade (a folder path), and where to write the reports. Offer a folder next to the repository, not inside it. Reports are never written into the graded repository.
3. **Is there an infrastructure repository for it?** Look at the folders next to the repository. Any that is a git repository whose file list (`git ls-files '*.tf'`) has Terraform files is a candidate. Ask "Is there an infrastructure repository for this one?" and offer the candidates, "None" and "Another folder". Never guess, and offer it only for an app or API profile. If the Terraform is inside the repository itself, add the `terraform-aws` profile instead. Protections that live in infrastructure (rate limits, alarms, separate environments) are credited only when it is given, and the report says so. If the user picks one, add `--infra <folder>` to every command below. Then ask: "Would you like the infrastructure repository graded on its own as well?" If yes, run steps 3 to 6 again for it with the `terraform-aws` profile and no `--infra`.
4. **Permissions, in plain words:**
   - May it run the project's own tools (tests, a dependency check, the build)? This is what measures test results and page size. The build creates a `dist` folder inside the repository. Without it those areas show "Not checked".
   - May helper agents read short excerpts of the code (the tool chooses them, and removes secrets) to judge design questions? This happens inside the current Claude Code session.

## 2. Choose the profile from the files

Look at the repository's file list only (`git ls-files`). Do not read code to decide.

| If the repository has | Profile |
| --- | --- |
| `package.json` with React, Vite or another web framework | `node-react` (add `--app-dir <folder>` if the app is in a sub-folder) |
| `package.json` with a server framework and no browser app (Fastify, Express, Koa, Hono, NestJS: an API) | `node-api` (add `--app-dir <folder>` if the API is in a sub-folder) |
| `package.json` with no web framework (a command-line tool or library) | `node-tool` |
| a `supabase/` folder with SQL migrations | add `supabase` |
| `*.tf` files for AWS | `terraform-aws` |

Combine with a comma. If nothing fits, say so plainly: greenlitcode can grade React and Vite web apps, Node.js APIs and tools, Supabase migrations and Terraform on AWS, and other languages such as C#, Python, Go and Java are not supported yet. Offer to open a "Support another kind of project" issue for them, and stop. Never pick a nearby profile to get a result: a profile that does not fit the code grades nothing, and the report says so.

## 3. Measure

```sh
node src/cli.mjs repo --path <repo> --profile <profiles> [--app-dir <dir>] [--infra <folder>] [--run-checks] --out <dir>
```

This writes `<repo>-<date>.scorecard.json` and a first report in the output folder. Judged areas show as "Pending".

If the report opens with "Not graded: the profile does not fit this repository", tell the user what it says in plain words, and stop. Do not run the judge.

## 4. Judge, with fresh helper agents

Cost: each helper reads one prompt file (about 45,000 characters) and uses roughly 55,000 tokens. Three runs for each of four areas is about 12 runs, so tell the user this is a large job on a plan with usage limits. If they want it cheaper, use one run per area. The report then says plainly that there is no consistency check.

1. Write the prompts for the judged areas:

   ```sh
   node src/cli.mjs judge --scorecard <dir>/<repo>-<date>.scorecard.json --path <repo> [--infra <folder>] --prompt-pack <dir>/pack
   ```

2. For each area file in the pack, start **three independent helper agents**, one per run, each with a fresh context. Give each exactly this task and nothing else:

   > Read the file `<pack file>`. Follow its System and User sections. Answer with only the JSON object its schema describes. Read no other file and use no other tool.

   Use the same model for all of them. Do not show an agent another agent's answer, a previous report, or anything about the repository. If an agent wraps its JSON in a code fence, copy only the JSON inside the fence and change nothing else. If an answer is not valid JSON at all, ask that same agent once to resend it as JSON only.

3. Save all answers in one file, `<dir>/answers.json`, as `{ "_meta": { "model": "<the model name you are running as>", "by": "the greenlitcode skill" }, "<area id>": [ <answer>, <answer>, <answer> ], ... }`. Do not edit, merge or improve the answers.

4. Run the same measuring command again with the answers added. This writes the final report, with the judged areas graded:

   ```sh
   node src/cli.mjs repo --path <repo> --profile <profiles> [--app-dir <dir>] [--infra <folder>] [--run-checks] --answers <dir>/answers.json --out <dir>
   ```

## 5. If the tool rejects answers

The tool checks that every quote really appears in the code it was shown and that every number comes from the measurements. An area that failed shows "Not graded", with the reasons under `discarded` in the scorecard file. Give those reasons to fresh agents for that area only, once, then rerun step 4. If it still fails, report the area as not graded. Never weaken a check or write an answer yourself.

If the three runs disagree by more than one grade step, the report shows "Disputed". Say so and leave the decision to the user.

## 6. Tell the user

Open the final report and report from it, using its own words and numbers:

1. The overall grade, and which areas are below the user's bar. Ask for their bar; the default is B-.
2. The top five rows of "Raising the grade", easiest first, with the effort for each.
3. What was not checked or not graded, and why.
4. How the judged areas were graded (the report's "Judged areas" line says how many runs and by which model).

Then state plainly: the measured areas come from scripts and are repeatable; the judged areas are an LLM's opinion from limited excerpts, checked for real quotes but still a draft to review.

## 7. Offer the report as a PDF

When you have told the user the results, ask: "Would you like the report card as a PDF? I can open it for you." If they say yes, run:

```sh
node src/cli.mjs pdf --report <dir>/<repo>-<date>.REPORT-CARD.md --open
```

It writes the PDF next to the report and opens it in the user's default PDF program. It prints through Microsoft Edge, Google Chrome or Chromium, so if the command says none was found, tell the user and offer the Markdown report instead. Do not ask again if they say no.

## 8. Offer a before and after report

If the output folder already holds an earlier `<repo>-<date>.scorecard.json` for the same repository (not today's file), ask: "I found an earlier run from <date>. Would you like a progress report that shows what changed?" If they say yes, run:

```sh
node src/cli.mjs compare --before <earlier>.scorecard.json --after <today>.scorecard.json --out <dir>
```

Tell the user the stage and overall change, what got better or worse, and what is still to do, in the report's own words. A one-step change in a judged area is normal variation, not progress. Do not ask again if they say no.

## Never

- Change the graded repository, commit, or write anywhere except the output folder.
- Type a measured number or change a grade.
- Skip the tool's checks, or run commands other than those above.
- Send code anywhere other than the helper agents in this session.
