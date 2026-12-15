# Profiles

A profile lists which collectors to run and how to grade the results. They are plain JSON in `profiles/`.

| Profile | For |
| --- | --- |
| `node-react` | A Node/TypeScript web application |
| `node-api` | A Node.js HTTP API (Fastify, Express, Koa, Hono, NestJS), including APIs deployed as serverless functions. Grades routes, input validation, access control, headers, secrets, logging and reliability, and has judged areas for architecture, scalability, security design and reliability. Text matches cannot show that every route is protected, so the judged security design area carries that question. |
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

## Writing a profile

A profile is one JSON file in `profiles/`. Start from the closest existing one (`node-tool` is the smallest). Profiles can be combined on the command line (`--profile node-react,supabase`): their collectors, derived metrics and areas are joined in order, so area ids must not clash.

**Top level**

| Field | Meaning |
| --- | --- |
| `name`, `version`, `description` | Shown in the report header as `name@version`. Change `version` when a rule changes. |
| `collectors` | What to measure. Each entry is `{ "id": "<collector>", "as": "<name>", "scope": "root", "options": { ... } }`. The collector ids are the ones in `src/collectors/index.mjs`. A `command` collector may use `"command": "{pm}"` for the project's package manager (found from its lock file, with npm as the fallback for running scripts), and `argsByPm` to give the arguments for each one; a package manager without an entry is skipped with a reason (`unsupported` words it). Numbers can be read from the output by `regex`, or by `json` path, with `countJson` as the fallback that counts advisories by severity, which is how `bun audit --json` is read. `as` is the namespace for its metrics; without it the id is used. `scope: "root"` reads the repository root instead of `--app-dir`. |
| `derived` | Metrics computed from others, for example `{ "name": "tests.ratio", "ratio": ["testsize.lines", "size.lines"] }`. |
| `fits` | Optional. Conditions that must not fail for the profile to apply, each `{ "m", "op", "v", "why" }`, for example `lang.jsShare >= 0.5`. When one fails, the profile's areas are "not graded" with the reason, nothing from it is judged, and if no profile fits there is no overall grade or stage. The `languages` collector (`as: "lang"`) provides the counts. A metric that was not collected does not fail the condition. |
| `skips` | Optional. Folders that are copied-in or generated code and are not the team's, as `{ "glob": "src/components/ui/**", "why": "shadcn/ui components copied into the project" }`. They are left out of every source count, and the report lists them. |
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
- **`rules`**: checked in order, first match wins. A rule has `all` (every condition) or `any` (at least one), each condition being `{ "m", "op", "v" }` with `op` one of `==`, `!=`, `<`, `<=`, `>`, `>=`. A collector can read the infrastructure repository (`--infra`) instead of the application: give it `"repo": "infra"` in its options. With no infrastructure repository given it reports zeros, plus a `provided` metric of 0, so a profile's rules can credit a protection found there with `any` or a second rule, and `{m|infra}` in a basis prints "not checked, no infrastructure repository was given" instead of a misleading "no". In a judged area, an evidence source with `"scope": "infra"` is read from it and skipped when none was given. A condition may carry its own `action`: when that rule is the next grade up, the step shown is made from the `action` of each condition that does not hold yet, so a documentation area that only lacks a CODEOWNERS file says exactly that. The last rule must be a catch-all with `"all": []`. A rule can carry its own `basis` to replace the area's text, and its own `action` that replaces the area's improvement step when this rule is the next grade up (so a lint area that only lacks a formatter says so), and a grade of `N/A` means "not graded". If a metric a condition needs was not collected (for example the checks were not run), the area shows "Not checked" instead of guessing, unless an earlier condition already settles the answer.
- **`caps`**: lower the grade to `max` when `when` holds. They never raise it.
- **`basis`**: the plain-language explanation in the report, in words a non-engineer can follow. Metrics go in braces: `{size.files}`; `{m|yes}` gives yes or no; `{m|ok}` gives passes or fails for an exit code; `{m|pct}` adds a percent sign; `{m|ratio}` shows 0.62 as 62%; `{m|noun:one:many}` gives "1 one" or "3 many"; `{@collector:3}` lists the first three pieces of evidence (such as the largest files) and `{@collector:3|files}` lists just the file names. These also work in `improve.action`, so a step can name the files to start with; `[[ ... ]]` is left out if anything inside was not collected. A metric that was not collected is an error, never a blank.
- **`improve`**: feeds "Raising the grade" and "Where you are and what is next". `action` says what to do. `effort` is `Small`, `Medium` or `Large`. `owner` is `assistant` (a small, well-defined change a coding assistant can make and you can check), `engineer` (design judgment, or hard to undo) or `you` (a product decision before it is work). `npm test` fails if a measured area with an `improve` entry has no valid owner.

**A judged area** has `"kind": "judged"` and no `rules`. It needs a `question`, a `prompt` (the file name in `prompts/judge/`, without `.md`) and an `evidence` block that says which files the judge may see:

```json
{ "id": "architecture", "title": "Architecture", "kind": "judged", "group": "Architecture and structure", "weight": 4,
  "source": { "references": [], "thresholds": "tool", "note": "The questions are this tool's own checklist." },
  "question": "Are the entry point, the logic and the input and output separated?",
  "prompt": "node-tool-architecture",
  "evidence": { "totalChars": 70000, "sources": [{ "scope": "app", "globs": ["bin/*", "src/{cli,index,main}.*", "package.json"], "maxFiles": 5, "maxChars": 6000 }] } }
```

Write the prompt file in the style of the existing ones, and keep the grade guidance in it close to the rubric. See [The LLM judge](COMMAND-LINE.md#the-llm-judge) for how answers are checked.

**Before you open a pull request**

1. Run `npm test`. It checks that rules are well formed, the last rule is a catch-all, every metric used comes from a collector in the profile, every area has a source, and every `improve` entry has an owner.
2. Run the profile on a real repository with `--out` pointing outside it, and read the report. Check that each `basis` reads naturally for both a good and a bad result, and that the grade matches what you would say as a reviewer.
3. Keep project and company names out of profiles and prompts.

If no existing collector measures what you need, add one in `src/collectors/` and register it in `src/collectors/index.mjs`. A collector returns `metrics` (numbers) and optional `evidence` (files and notes), and gets a test.
