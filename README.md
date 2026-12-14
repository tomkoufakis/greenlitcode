# ratemycode

Grade a code repository, or a group of repositories that make up one system, against a written rubric. Each run produces a JSON file with every measurement and a Markdown report card.

Most of a grade comes from measurements: file sizes, test results, dependency audits, CI configuration, Terraform and IAM patterns. Areas that need judgment, such as architecture and scalability, are graded by an LLM from bounded evidence, and every claim it makes must quote the source.

## Example

This is what a run produces: [a sample report](docs/examples/ratemycode.REPORT-CARD.md) ([PDF](docs/examples/ratemycode.REPORT-CARD.pdf)) from grading this tool with its own rubric. It opens with a development stage, then grades each area with a plain-language reason, then lists what to fix first and who should do it. Architecture shows as disputed because the three judge runs disagreed by more than one grade step, which is how the tool reports a result a person needs to decide. The sample reflects the repository as of the commit named in its header, so its numbers will drift from the current code.

There is also a [sample progress report](docs/examples/ratemycode.PROGRESS-REPORT.md) ([PDF](docs/examples/ratemycode.PROGRESS-REPORT.pdf)), which compares two runs of the same repository. It is a demonstration, and says so at the top: the first run is a copy of this tool with its licence, CI workflow, linter, type-check setup and contributor documents removed, measured with the same checks, and the later run is the published repository. Both runs are real measurements, but the first is a constructed starting point, not this project's history.

## Requirements

- Node.js 22 or later
- `git` on the PATH. Only tracked files are read.
- Optional: an Anthropic API key or `ant auth login`, for the LLM judge
- Optional: the target repository's own tools (`npm`, `terraform`) for `--run-checks`

## Install

```sh
git clone <this repository>
cd ratemycode
npm install
npm test
```

### Install with Claude Code

If you use Claude Code and would rather not run commands yourself, paste this into a Claude Code conversation:

```text
Install the ratemycode Claude Code skill for me. Check that Node.js 22 or later and git are
installed; if one is missing, tell me how to install it and stop. Then clone
https://github.com/tomkoufakis/ratemycode.git into a folder next to my projects (ask me
where if unsure), run `npm install`, run `npm test`, and run `npm run install-skill`. Do not change
anything else. When it is done, tell me to start a new conversation and say "grade this repository".
```

`npm run install-skill` links the skill into `~/.claude/skills`. It never replaces an existing skill of the same name, and running it twice does nothing the second time.

## Usage

Point the tool at the repository to grade and choose a profile:

```sh
node src/cli.mjs repo --path ../my-app --profile node-react --out ../scorecards
```

This reads the tracked files of `../my-app` and writes two files to the `--out` directory, which is required and is created if missing. Reports are never written into the repository being graded, and you choose where they go:

```
../scorecards/my-app-2026-01-31.scorecard.json    every metric, with evidence and the rubric version
../scorecards/my-app-2026-01-31.REPORT-CARD.md    the report card
```

Options for `repo`:

| Option | Meaning |
| --- | --- |
| `--path <dir>` | Repository to grade (required) |
| `--profile <names>` | One or more profiles, comma separated, for example `node-react,supabase` (required) |
| `--app-dir <dir>` | The application lives in this sub-folder; CI files and repository-level files are still read from the root |
| `--run-checks` | Also run the project's own tooling: tests with coverage, type check, `npm audit`, the production build (to measure first-load size), `terraform fmt`. The build writes its output folder (for example `dist/`) inside the repository |
| `--answers <file>` | Judge the judged areas from recorded answers in the same run, and write one final report (see [The LLM judge](#the-llm-judge)) |
| `--send` | Judge the judged areas through the Anthropic API in the same run. Sends excerpts of the repository |
| `--out <dir>` | Directory for the report files (required) |

Without `--run-checks`, nothing from the target repository is executed. Areas that need a test or audit result are reported as "Not checked" instead of being graded on partial data. `--run-checks` runs scripts from the repository under test, so use it only on code you trust. Install the target's dependencies first; the tool does not.

### Several repositories as one system

A system manifest lists repositories and a profile for each. It adds checks across repositories, for example whether the code in one repository calls database names that another repository defines. See [systems/example.json](systems/example.json).

```sh
node src/cli.mjs system --manifest path/to/system.json --run-checks --out ../scorecards
```

The manifest is a configuration file that you write; nothing generates it. Its fields:

| Field | Meaning |
| --- | --- |
| `name`, `version` | Identify the system and the manifest. Both are recorded in the report. |
| `repos[]` | Each repository: a `key` used in metric names, a `path` (relative to the manifest), an optional `appDir`, and the `profiles` to apply. `overrides` changes a collector's options for that repository. |
| `contract` | The cross-repository check. `provider` is the repository and SQL globs that define database names. `consumers` are the repositories and globs whose code calls them. `ci` and `types` say how to detect that the provider's CI applies migrations and shares generated types. `ignore` lists names to skip. |
| `areas[]` | Areas graded across the repositories, with the same rules and caps as a profile. Metrics are named `contract.<metric>` or `<repo key>:<namespace>.<metric>`. |

Keep your real manifest outside this repository; [systems/example.json](systems/example.json) shows the shape.

#### Drafting a manifest with an LLM

An LLM can draft the manifest from file listings alone. It needs no source code, so nothing sensitive has to be pasted.

1. For each repository, run `git ls-files` and keep the output. For a large repository, `git ls-files | head -300` is enough.
2. Note which repository defines the database (its SQL migrations) and which repositories call it.
3. Paste the prompt below, with `systems/example.json` and the listings filled in, into any LLM.
4. Save the JSON outside this repository and run `node src/cli.mjs system --manifest <file> --out <dir>`.
5. Check the result: `contract.consumerRefs` in the scorecard JSON should not be 0, and the evidence should list names you recognise. A zero means the consumer globs match no files. The tool rejects a manifest that names a profile or repository that does not exist.

```text
Write a ratemycode system manifest. Use the example manifest below as the exact
schema; change values only. Output the JSON in one code block, then a short list of
any value you were unsure of. Use only paths that appear in the file listings; do not
invent any.

Repositories (key, path relative to the manifest file, app sub-folder if any, profiles
chosen from node-react, supabase, terraform-aws):
<list>

Database contract:
- provider repository, and the glob of its SQL migration files: <...>
- consumer repositories, and globs of the source files that call the database
  (exclude tests and node_modules): <...>
- a regex matching the provider's CI step that applies migrations, or "none": <...>
- a glob for generated database types, or "none": <...>

Example manifest:
<paste systems/example.json>

File listings:
<repository key>:
<paste git ls-files output>
```


## Profiles

A profile lists which collectors to run and how to grade the results. They are plain JSON in `profiles/`.

| Profile | For |
| --- | --- |
| `node-react` | A Node/TypeScript web application |
| `node-tool` | A plain Node.js command-line tool or library: no web framework, no database, no infrastructure code |
| `supabase` | SQL migrations for a Supabase or Postgres schema; combine with an app profile |
| `terraform-aws` | A Terraform repository for AWS, with Lambda sources beside it |

An area has rules, checked in order. The first rule whose conditions hold sets the grade. A cap can then lower the grade but never raise it:

```json
{ "id": "file-size", "title": "File and component size", "kind": "measured",
  "basis": "{size.files} files; {size.overHard} over {size.hardLimit} lines.",
  "rules": [
    { "grade": "A", "all": [{ "m": "size.overHard", "op": "==", "v": 0 }] },
    { "grade": "C", "all": [] }
  ] }
```

Each area has a `weight`. The overall grade is a weighted average, so heavier areas move it more. The weights are this tool's judgment and follow two questions: how bad is it if this area is weak, and how expensive is it to fix once the code has grown? `4` is structural (architecture, scalability, coupling, the database), the areas that drive refactoring and cost most to change late. `3` is consequence (security, tests, environments, reliability). `2` affects maintainability, and `1` is hygiene (lint, file size, documentation files). An area of weight 3 or more is critical: the overall cannot be more than three steps on the letter scale (about one letter) above the weakest critical area, so one bad structural or security area cannot be averaged away.

Each area also names where its rules come from: `"source": { "references": [...], "thresholds": "reference" | "partly" | "tool", "note": "..." }`. A reference supports a practice, such as pinning GitHub Actions to a commit or enabling row-level security. It does not usually set the cut-off between a B and a C. `partly` means the practice is from the reference and the cut-offs are this tool's, and `tool` means no published standard was found and the area is this tool's own checklist. The report lists all of this under "Where the rules come from", and `npm test` fails if an area has no source or a reference without a link.

Thresholds are written in the profile, so a rule such as "over 400 lines" is visible and versioned. The text in `basis` is filled from metrics, and the renderer fails if it refers to a metric that was not collected, so numbers in a report cannot be typed in by hand.

To add a stack, see [Writing a profile](#writing-a-profile).

### Writing a profile

A profile is one JSON file in `profiles/`. Start from the closest existing one (`node-tool` is the smallest). Profiles can be combined on the command line (`--profile node-react,supabase`): their collectors, derived metrics and areas are joined in order, so area ids must not clash.

**Top level**

| Field | Meaning |
| --- | --- |
| `name`, `version`, `description` | Shown in the report header as `name@version`. Change `version` when a rule changes. |
| `collectors` | What to measure. Each entry is `{ "id": "<collector>", "as": "<name>", "scope": "root", "options": { ... } }`. The collector ids are the ones in `src/collectors/index.mjs`. `as` is the namespace for its metrics; without it the id is used. `scope: "root"` reads the repository root instead of `--app-dir`. |
| `derived` | Metrics computed from others, for example `{ "name": "tests.ratio", "ratio": ["testsize.lines", "size.lines"] }`. |
| `areas` | What to grade, in report order. |

Every metric is named `<as>.<metric>`, for example `size.overHard`. Rules, caps and `basis` text can only use metrics from the collectors in the same profile, and `npm test` fails if one does not.

**A measured area**

```json
{ "id": "tests", "title": "Tests", "kind": "measured", "group": "Code quality", "weight": 3,
  "source": { "references": [{ "name": "DORA: test automation", "url": "https://dora.dev/capabilities/test-automation/" }],
              "thresholds": "tool", "note": "Why the cut-offs are what they are." },
  "improve": { "action": "Add tests for the parts that matter most.", "effort": "Medium", "owner": "engineer" },
  "basis": "{tests.passed} pass and {tests.failed} fail. Test code is {tests.ratio|ratio} the size of the source.",
  "rules": [
    { "grade": "A", "all": [{ "m": "tests.failed", "op": "==", "v": 0 }, { "m": "tests.ratio", "op": ">=", "v": 0.5 }] },
    { "grade": "D", "all": [] }
  ],
  "caps": [{ "when": { "m": "tsc.exitCode", "op": "!=", "v": 0 }, "max": "C", "why": "the type check fails" }] }
```

- **`weight`**: 1 hygiene, 2 maintainability, 3 consequence, 4 structural (see above). Weight 3 or more makes the area critical for the overall grade and for the stage shown at the top of the report.
- **`group`**: the heading its table appears under.
- **`source`**: required. `thresholds` is `reference`, `partly` or `tool`. Anything other than `tool` needs at least one reference with an `https` link. `tool` needs a `note`.
- **`rules`**: checked in order, first match wins. A rule has `all` (every condition) or `any` (at least one), each condition being `{ "m", "op", "v" }` with `op` one of `==`, `!=`, `<`, `<=`, `>`, `>=`. The last rule must be a catch-all with `"all": []`. A rule can carry its own `basis` to replace the area's text, and its own `action` that replaces the area's improvement step when this rule is the next grade up (so a lint area that only lacks a formatter says so), and a grade of `N/A` means "not graded". If a metric a condition needs was not collected (for example the checks were not run), the area shows "Not checked" instead of guessing, unless an earlier condition already settles the answer.
- **`caps`**: lower the grade to `max` when `when` holds. They never raise it.
- **`basis`**: the plain-language explanation in the report, in words a non-engineer can follow. Metrics go in braces: `{size.files}`; `{m|yes}` gives yes or no; `{m|ok}` gives passes or fails for an exit code; `{m|pct}` adds a percent sign; `{m|ratio}` shows 0.62 as 62%; `{m|noun:one:many}` gives "1 one" or "3 many"; `{@collector:3}` lists the first three pieces of evidence (such as the largest files); `[[ ... ]]` is left out if anything inside was not collected. A metric that was not collected is an error, never a blank.
- **`improve`**: feeds "Raising the grade" and "Where you are and what is next". `action` says what to do. `effort` is `Small`, `Medium` or `Large`. `owner` is `assistant` (a small, well-defined change a coding assistant can make and you can check), `engineer` (design judgment, or hard to undo) or `you` (a product decision before it is work). `npm test` fails if a measured area with an `improve` entry has no valid owner.

**A judged area** has `"kind": "judged"` and no `rules`. It needs a `question`, a `prompt` (the file name in `prompts/judge/`, without `.md`) and an `evidence` block that says which files the judge may see:

```json
{ "id": "architecture", "title": "Architecture", "kind": "judged", "group": "Architecture and structure", "weight": 4,
  "source": { "references": [], "thresholds": "tool", "note": "The questions are this tool's own checklist." },
  "question": "Are the entry point, the logic and the input and output separated?",
  "prompt": "node-tool-architecture",
  "evidence": { "totalChars": 70000, "sources": [{ "scope": "app", "globs": ["bin/*", "src/{cli,index,main}.*", "package.json"], "maxFiles": 5, "maxChars": 6000 }] } }
```

Write the prompt file in the style of the existing ones, and keep the grade guidance in it close to the rubric. See [The LLM judge](#the-llm-judge) for how answers are checked.

**Before you open a pull request**

1. Run `npm test`. It checks that rules are well formed, the last rule is a catch-all, every metric used comes from a collector in the profile, every area has a source, and every `improve` entry has an owner.
2. Run the profile on a real repository with `--out` pointing outside it, and read the report. Check that each `basis` reads naturally for both a good and a bad result, and that the grade matches what you would say as a reviewer.
3. Keep project and company names out of profiles and prompts.

If no existing collector measures what you need, add one in `src/collectors/` and register it in `src/collectors/index.mjs`. A collector returns `metrics` (numbers) and optional `evidence` (files and notes), and gets a test.


## The LLM judge

Areas marked `"kind": "judged"` carry a question and a prompt in `prompts/judge/`. After a normal run, the judge grades them:

```sh
# Show which files would be sent for each area. Sends nothing. This is the default.
node src/cli.mjs judge --scorecard ../scorecards/my-app-2026-01-31.scorecard.json --path ../my-app

# Call the Anthropic API. Excerpts of the repository leave your machine.
node src/cli.mjs judge --scorecard ../scorecards/my-app-2026-01-31.scorecard.json --path ../my-app --send --out ../scorecards
```

How it works:

1. The profile selects files by glob, and they are cut to a size budget. Secrets are redacted. Files such as `.env`, `*.tfvars`, `*.pem` and Terraform state are never sent.
2. The model must answer with a JSON object: grade, confidence, rationale, findings, and missing evidence. Each finding cites an excerpt and quotes it.
3. A finding counts only if the quote appears in the excerpt it cites. An answer with too few verified findings is retried once and then discarded.
4. Each area is judged three times. The median grade is used, and ties go to the lower grade. If the runs differ by more than one grade step, the area is shown as "Disputed".
5. Measured facts can cap a judged grade.

With `--answers`, the number of runs is the number of recorded answers per area, so one answer is one run and is labelled as having no consistency check. The default model is `claude-opus-5-5`; change it with `--model`. That model takes no temperature setting, so consistency comes from the repeat runs and the checks above. Credentials and other settings are described under [Configuration](#configuration).

Without an API key:

```sh
node src/cli.mjs judge --scorecard ... --path ... --prompt-pack ../scorecards/pack            # write the prompts, run them yourself
node src/cli.mjs judge --scorecard ... --path ... --answers answers.json --out ../scorecards  # replay recorded answers

# Or in one step, measuring and judging together, with a single report as the result
node src/cli.mjs repo --path ../my-app --profile node-react --run-checks --answers answers.json --out ../scorecards
```

### Before and after

After you have fixed things, run the tool again and compare the two saved results:

```sh
node src/cli.mjs compare --before <first>.scorecard.json --after <later>.scorecard.json --out <dir>
```

The progress report shows the development stage and overall grade before and after, which areas got better or worse, which suggested steps are done, and what is still to do. It reads only the two saved files and measures nothing again. The two files must be for the same repository. A one-step change in an area graded by the LLM judge is shown as normal variation, not as progress, and areas missing a grade in either run are listed as not compared. `--note <text>` prints a line under the title, for example to say that a report is a demonstration.

### Report as a PDF

```sh
node src/cli.mjs pdf --report ../scorecards/my-app-2026-01-31.REPORT-CARD.md --open
```

This writes a PDF next to the report (or to `--pdf-out`) and opens it with `--open`. It prints through an installed Microsoft Edge, Google Chrome or Chromium, so nothing needs to be installed beyond one of those. If none is found, set `BROWSER_PATH` to the browser's full path.

## Using it from Claude Code

[skills/ratemycode/SKILL.md](skills/ratemycode/SKILL.md) is a Claude Code skill that drives this tool, so someone can say "grade this repository" and be asked only for a folder, an output folder and two permissions. The skill runs the same commands as above, in the same order, and changes none of the checks.

To install it, run `npm run install-skill` from this folder. It links the skill into `~/.claude/skills` (a junction on Windows, which needs no administrator rights) and leaves any existing skill of the same name alone. The skill finds this tool through that link, so no environment variable is needed.

To do it by hand instead, copy or link the folder into your skills folder, and optionally tell the skill where this tool lives:

```sh
ln -s "$(pwd)/skills/ratemycode" ~/.claude/skills/ratemycode      # macOS or Linux, for every project
export RATEMYCODE_DIR="$(pwd)"
```

On Windows, use a junction, which needs no administrator rights (PowerShell, from this folder):

```powershell
New-Item -ItemType Directory -Force "$env:USERPROFILE\.claude\skills" | Out-Null
New-Item -ItemType Junction -Path "$env:USERPROFILE\.claude\skills\ratemycode" -Target "$PWD\skills\ratemycode"
[Environment]::SetEnvironmentVariable('RATEMYCODE_DIR', "$PWD", 'User')
```

Then start a new Claude Code conversation. If the skill cannot find the tool, it asks where it is.

What changes compared with the CLI alone is who judges. The skill starts three fresh helper agents per judged area, each seeing only that area's prompt file, and saves their answers for the tool to check. The tool still verifies every quote and number. Because the judge is whichever model the user's session runs, consistency holds within a model version, not across versions. The report states the model and the number of runs. For CI, or when you need a pinned model, use `--send` with an API key.

## Configuration

The tool has no configuration file. Everything is a command-line option, and the only environment variable it reads itself is the optional `BROWSER_PATH` (see below). The other exception is the Anthropic SDK, which `judge --send` loads and which reads these, in this order of precedence:

| Variable | Use |
| --- | --- |
| `ANTHROPIC_API_KEY` | API key |
| `ANTHROPIC_AUTH_TOKEN` | Bearer token, used if there is no API key |
| `ANTHROPIC_PROFILE` | Selects a named profile created by `ant auth login` |
| `ANTHROPIC_BASE_URL` | Alternative API endpoint |

With none of these set, the SDK uses the active profile from `ant auth login`. Nothing is read from or written to disk by this tool for credentials.

`BROWSER_PATH` is read by the `pdf` command, and only if you want to choose the browser it prints with.

Judge options: `--model` (default `claude-opus-5-5`) and `--repeats` (default 3). `--run-checks` starts the target's commands with `CI=true` and colour disabled so that their output can be read.

## Limitations

- Counts are text matches. For instance, the policy count in the `supabase` profile does not show that each policy is correct.
- Settings that live outside the repository (branch protection, approval rules, live cloud state) are not read.
- First-load size is measured only for apps whose build writes `dist/index.html` and needs `--run-checks`. Without it, the judged performance area says what it could not see.
- `terraform validate` is not run, because `terraform init` can rewrite the lock file.
- The judge covers repository scorecards, not the cross-repository areas of a system.
- The judge has been tested with recorded answers only, and the skill has not yet been run end to end.

## Layout

```
profiles/         rubric per stack
systems/          example system manifest
prompts/judge/    one prompt per judged area, and the shared system prompt
src/collectors/   one module per kind of measurement
src/judge/        evidence selection, answer checks, providers
src/              runner, renderer, CLI
scripts/          install-skill, which links the Claude Code skill
docs/examples/    a sample report
test/             node:test suites
```

## License

[MIT](LICENSE). Copyright (c) 2026 Tom Koufakis.
