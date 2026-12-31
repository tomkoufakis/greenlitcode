# Command-line reference

Everything the tool does can be run from a terminal. Most people should use it through Claude Code instead (see the [README](../README.md)); this page is for engineers, for CI, and for anyone who wants to know exactly what runs.

## Requirements

- Node.js 22 or later
- `git` on the PATH. Only tracked files are read.
- Optional: an Anthropic API key or `ant auth login`, for the LLM judge
- Optional: the target repository's own tools (`npm`, `terraform`) for `--run-checks`

## Install by hand

```sh
git clone https://github.com/tomkoufakis/greenlitcode.git
cd greenlitcode
git checkout $(git tag --sort=-v:refname | head -1)   # the newest release; skip this line to follow main
npm install
npm test
```

Releases are tagged `v<major>.<minor>.<patch>` and listed in the [changelog](../CHANGELOG.md). Install from a tag, not from `main`, which can change between releases. To update, run `git fetch --tags`, check out the newer tag, and run `npm install`.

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
| `--infra <folder>` | An infrastructure repository (Terraform) that belongs with this one. Rate limits, alarms, tracing and separate environments defined there are credited where the profile allows it, and the judge may read its files. The report says which repository was read, and whether a protection is switched on in each environment is not checked. Repeat the same value on `judge` and when you run again with `--answers` |
| `--exclude <globs>` | Also leave these paths out of every source count, comma separated, for example `src/generated/**`. Use it for copied-in or generated code. The report lists what was left out. Repeat the same value when you run again with `--answers` |
| `--answers <file>` | Judge the judged areas from recorded answers in the same run, and write one final report (see [The LLM judge](#the-llm-judge)) |
| `--send` | Judge the judged areas through the Anthropic API in the same run. Sends excerpts of the repository |
| `--out <dir>` | Directory for the report files (required) |

Without `--run-checks`, nothing from the target repository is executed. Areas that need a test or audit result are reported as "Not checked" instead of being graded on partial data. `--run-checks` runs scripts from the repository under test, so use it only on code you trust. Install the target's dependencies first; the tool does not.

For several repositories at once, see [Several repositories as one system](SYSTEMS.md).

## The LLM judge

Areas marked `"kind": "judged"` carry a question and a prompt in `prompts/judge/`. After a normal run, the judge grades them:

```sh
# Show which files would be sent for each area. Sends nothing. This is the default.
node src/cli.mjs judge --scorecard ../scorecards/my-app-2026-01-31.scorecard.json --path ../my-app

# Call the Anthropic API. Excerpts of the repository leave your machine.
node src/cli.mjs judge --scorecard ../scorecards/my-app-2026-01-31.scorecard.json --path ../my-app --send --out ../scorecards
```

How it works:

1. The profile selects files by glob, and they are cut to a size budget. Values that look like secrets are redacted, using the names and formats in `config/redaction.json`; a secret under an ordinary name can be missed, so read a prompt pack first if the repository is sensitive. Files such as `.env`, `*.tfvars`, `*.pem` and Terraform state are never sent.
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

## The Claude Code skill by hand

[skills/greenlitcode/SKILL.md](../skills/greenlitcode/SKILL.md) is a Claude Code skill that drives this tool, so someone can say "grade this repository" and be asked only for a folder, an output folder and two permissions. The skill runs the same commands as above, in the same order, and changes none of the checks.

Normally the install prompt in the [README](../README.md) does this for you. To install it yourself, run `npm run install-skill` from the repository folder. It links the skill into `~/.claude/skills` (a junction on Windows, which needs no administrator rights) and leaves any existing skill of the same name alone. The skill finds this tool through that link, so no environment variable is needed.

To do it by hand instead, copy or link the folder into your skills folder, and optionally tell the skill where this tool lives:

```sh
ln -s "$(pwd)/skills/greenlitcode" ~/.claude/skills/greenlitcode      # macOS or Linux, for every project
export GREENLITCODE_DIR="$(pwd)"
```

On Windows, use a junction, which needs no administrator rights (PowerShell, from this folder):

```powershell
New-Item -ItemType Directory -Force "$env:USERPROFILE\.claude\skills" | Out-Null
New-Item -ItemType Junction -Path "$env:USERPROFILE\.claude\skills\greenlitcode" -Target "$PWD\skills\greenlitcode"
[Environment]::SetEnvironmentVariable('GREENLITCODE_DIR', "$PWD", 'User')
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
- The dependency audit runs for npm, pnpm and bun projects, and is read for bun from the severities in `bun audit --json`. A production-only audit is available for npm and pnpm only, so a bun project's check for a high finding in a production dependency is reported as not run.
- Only the languages the profiles cover are graded (JavaScript and TypeScript, Terraform, and Supabase SQL). On a repository in another language, such as C#, Python, Go or Java, the report says the profile does not fit, grades nothing and gives no stage, instead of grading the few files it does understand.
- `terraform validate` is not run, because `terraform init` can rewrite the lock file.
- The judge covers repository scorecards, not the cross-repository areas of a system.
