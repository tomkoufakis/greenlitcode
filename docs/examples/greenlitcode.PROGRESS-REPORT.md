# Progress: greenlitcode

## Development Stage: Production-ready (unchanged)

> Demonstration. The first run is a copy of this tool with its licence, CI workflow, linter, type-check setup and contributor documents removed, measured with the same checks. The later run is the published repository. Architecture and Scalability were judged only in the later run.

- **First run:** 2026-12-14, commit `3026efb`, rules `node-tool@0.1.0`.
- **Later run:** 2026-12-14, commit `c518dea`, rules `node-tool@0.1.0`.
- **The runs graded different numbers of areas** (10 of 12 first, 11 of 12 later), so the overall grades are not strictly comparable. The area-by-area changes below are.

Overall: **B** to **A-** (weighted average 2.94 to 3.64, up).

Better: 5. Worse: 0. Unchanged: 5. Within normal variation: 0. Not compared: 2.

## What got better

| Area | Grade | Change | What the report says now |
| --- | --- | --- | --- |
| CI and delivery | D to A | 8 steps | 1 automated workflow runs on GitHub. They include: tests yes, lint yes, dependency or code scan yes, secret scan no. Approval rules and branch protection are GitHub settings and are not checked here. |
| Type checking | C to A | 6 steps | Type checking configured (a tsconfig or jsconfig file): yes. TypeScript is a dependency: yes. Without a type checker, wrong types are found only when the code runs. |
| Supply chain | B to A | 3 steps | Dependency lock file committed: yes. Automatic dependency updates (Dependabot) set up: yes. 0 of 2 build steps use a movable version tag. `npm audit` reports 0 issues (0 critical, 0 high); 0 of them in production dependencies. |
| Documentation and licensing | C to A | 6 steps | README: yes. Licence: yes. Contributing guide: yes. Security policy: yes. Instructions for AI assistants (CLAUDE.md or AGENTS.md): yes. |
| Lint and conventions | C to B+ | 4 steps | Automatic code checks (a linter) set up: yes. Automatic formatting (Prettier) set up: no. 0 places switch a check off. |

## Steps from the first report that are done

These were the suggested steps for the areas that improved.

| Step | Who | Effort |
| --- | --- | --- |
| Add a workflow that runs the tests, the linter and a dependency check on every pull request. | Ask your AI assistant | Small |
| Add a tsconfig.json or jsconfig.json with type checking turned on (TypeScript, or JSDoc types checked by `tsc`), and run it in CI. | Needs an engineer | Medium |
| Add a linter (ESLint or Biome) and a formatter config, and run lint in CI. | Ask your AI assistant | Small |
| Add a LICENSE file, a CONTRIBUTING guide and a SECURITY policy, next to a README that says how to install and use the tool. | Ask your AI assistant | Small |
| Add Dependabot, pin GitHub Actions to commit SHAs, commit the lock file, and fix high or critical `npm audit` findings. | Ask your AI assistant | Small |

## Still to do

Areas below B- come first, then the easiest.

| Step | Who | Effort |
| --- | --- | --- |
| Add a formatter config (Prettier, or the formatter built into Biome), and run it in CI. | Ask your AI assistant | Small |
| State the intended repository size (files and largest file) in the README or the collector docs, and skip or warn on files above a byte limit before reading them in the size and pattern collectors. | Needs an engineer | Small |
| Replace the per-folder git check-ignore calls with a single git call that takes all candidate names, and add a timeout to the spawnSync calls. | Needs an engineer | Small |
| Replace shell commands with direct calls that take an argument list, and remove any use of eval or the Function constructor. | Needs an engineer | Medium |
| Read each in-scope file once and apply all patterns to that text in a single pass, instead of re-reading files per pattern; count lines without building extra copies for large files. | Needs an engineer | Medium |

## Unchanged

Security signals: B, Tests: A, Error handling: A, File size: A, Repository structure: A.

## Not compared

- **Architecture.** Before: pending. After: disputed. It needs a grade in both runs to be compared.
- **Scalability.** Before: pending. After: B-. It needs a grade in both runs to be compared.

Measured areas come from scripts and are repeatable. Judged areas are an LLM's opinion, checked for real quotes, and are a draft to review. A step is one notch on the grade scale, such as B to B+. This report only compares the two saved results; it measures nothing again.
