# Scorecard: greenlitcode

## Development Stage: Production-ready

State of `c518dea`, 2026-12-14. Rubric `node-tool@0.1.0`, greenlitcode@0.1.0.

- **Read from the repository:** file sizes, patterns in the code, CI and infrastructure configuration. Only files tracked by git are read.
- **Project tooling (tests, type check, audit):** run on this machine.
- **Judge runs disagree, a person needs to decide:** Architecture.
- **Source counts:** 21 source files, 1,874 lines (tests excluded); 13 test files.
- **Judged areas:** graded by claude-sonnet-5-5 (the greenlitcode skill), 3 runs per area.

Overall: **A-** (weighted average 3.64; areas that could cause a breach, an outage or blocked change count three times, hygiene areas once). Graded 11 of 12 areas.

**Nothing is below B-.**

Strongest: Repository structure: A, Documentation and licensing: A. Weakest: Scalability: B-, Security signals: B.

## Where you are and what is next

**Production-ready.** Reasonable to run for customers. Known gaps remain, but none that should stop a launch.

There is no higher step on this path. Keep the grades up as the project grows. These are the most useful things to do next:

| Step | Who | Effort |
| --- | --- | --- |
| Add a formatter config (Prettier, or the formatter built into Biome), and run it in CI. | Ask your AI assistant | Small |
| State the intended repository size (files and largest file) in the README or the collector docs, and skip or warn on files above a byte limit before reading them in the size and pattern collectors. | Needs an engineer | Small |
| Replace the per-folder git check-ignore calls with a single git call that takes all candidate names, and add a timeout to the spawnSync calls. | Needs an engineer | Small |

"Ask your AI assistant" means a small, well-defined change you can hand to a coding assistant and check yourself. "Needs an engineer" means design judgment or a change that is hard to undo. "Your decision" means the answer depends on what the product is for, so it is a choice before it is work.

The stages are this tool's own rule of thumb from the grades below, not an industry standard. A person who knows the product should confirm them.

How to read the grades: A would run in production as it is. B is sound, with known gaps. C works but will hurt as the team or the load grows. D is a risk now. A plus or minus sits between two letters.


## Architecture and structure

| Area | Grade | Basis |
| --- | --- | --- |
| Architecture | Disputed | Judge runs disagree by more than one grade (B+, B-, B-). A person needs to decide; see scorecard.json for each run's reasoning. |
| Scalability | B- (judged) | The tool works on tracked files of a repository, and most paths are bounded: evidence lists are capped, retries are capped at 2 attempts, and the measured facts show 21 source files and 1874 lines. Several collectors read every matching file whole into memory and re-read and re-scan the same files once per pattern, with no size cap, and a git process is started per untracked top-level folder. These paths are fine for ordinary repositories but would slow down on very large trees. No stated intended repository size and no timeouts on external calls are shown. Review details are below. |
| Repository structure | A | 0 files in git that do not belong there (zip exports, editor workspace files) and 0 stray folders beside the code. Not belonging: none. |
| Documentation and licensing | A | README: yes. Licence: yes. Contributing guide: yes. Security policy: yes. Instructions for AI assistants (CLAUDE.md or AGENTS.md): yes. |

## Code quality

| Area | Grade | Basis |
| --- | --- | --- |
| Tests | A | 107 automated tests pass and 0 fail, in 13 test files. Test code is 59% the size of the source code. Coverage is not measured. |
| Type checking | A | Type checking configured (a tsconfig or jsconfig file): yes. TypeScript is a dependency: yes. Without a type checker, wrong types are found only when the code runs. |
| Lint and conventions | B+ | Automatic code checks (a linter) set up: yes. Automatic formatting (Prettier) set up: no. 0 places switch a check off. |
| File size | A | 21 source files with 1,874 lines in total. 0 files are longer than 400 lines and 1 more are longer than 250. Long files are harder to read and to change safely. The largest: src/render.mjs (254 lines). |
| Error handling | A | 0 empty catch blocks hide errors, so failures can pass without a trace. 0 TODO or FIXME notes remain in the source. |

## Security, supply chain and delivery

| Area | Grade | Basis |
| --- | --- | --- |
| Security signals | B | 0 uses evaluate text as code, and 2 places run a shell command. Each is a way for untrusted input to become a command, so each should be reviewed. |
| Supply chain | A | Dependency lock file committed: yes. Automatic dependency updates (Dependabot) set up: yes. 0 of 2 build steps use a movable version tag. `npm audit` reports 0 issues (0 critical, 0 high); 0 of them in production dependencies. |
| CI and delivery | A | 1 automated workflow runs on GitHub. They include: tests yes, lint yes, dependency or code scan yes, secret scan no. Approval rules and branch protection are GitHub settings and are not checked here. |

## How the judged areas were reviewed

These grades are an LLM's opinion from limited excerpts. Every quote below was checked against the code it was shown.

**Scalability: B-.** 3 runs: B-, B-, B-; confidence medium.

- `src/collectors/files.mjs:25`: The size collector reads every matching file whole into memory just to count its lines, with no per-file size limit and no streaming.
- `src/collectors/files.mjs:63`: The pattern collector loops over patterns and, inside each, re-reads and re-scans every in-scope file, so work grows with files times patterns and whole files are held as strings (comment blanking makes another copy).
- `src/collectors/files.mjs:108`: A new git process is started synchronously for each untracked top-level folder, with no timeout.
- `src/collectors/files.mjs:67`: Evidence collection inside the match loop filters the whole evidence array for every match, a small repeated scan that is bounded only because the array holds few entries per pattern.
- `src/collectors/files.mjs:5`: Against the grade: output volume is deliberately capped, so memory held for evidence does not grow with the input.
- `src/judge/judge.mjs:111`: Against the grade: judge retries are bounded and runs are sequential, so API cost and concurrency do not grow with input.
- `src/pdf.mjs:51`: The PDF converter is a single linear pass over the lines, but it holds the whole report and the output array in memory; reports are small so this is acceptable.

Not shown to the judge: How repo.read and repo.files are implemented, and whether they cache file contents or impose a size limit; Whether the Anthropic provider sets request timeouts and limits the size of the excerpts it sends; The largest file in a typical target repository and the intended maximum repository size; The rest of src/pdf.mjs, to see how the browser process is run and whether it has a timeout.

## Raising the grade

Areas below B- come first, heaviest first, because they cost most to fix late. Then the rest, easiest first. Measured rows name the next grade up; judged rows come from the review.

| # | Action | Lifts | Effort |
| --- | --- | --- | --- |
| 1 | Add a formatter config (Prettier, or the formatter built into Biome), and run it in CI. | Lint and conventions B+ to A | Small |
| 2 | State the intended repository size (files and largest file) in the README or the collector docs, and skip or warn on files above a byte limit before reading them in the size and pattern collectors. | Scalability, judged B- | Small |
| 3 | Replace the per-folder git check-ignore calls with a single git call that takes all candidate names, and add a timeout to the spawnSync calls. | Scalability, judged B- | Small |
| 4 | Replace shell commands with direct calls that take an argument list, and remove any use of eval or the Function constructor. | Security signals B to A | Medium |
| 5 | Read each in-scope file once and apply all patterns to that text in a single pass, instead of re-reading files per pattern; count lines without building extra copies for large files. | Scalability, judged B- | Medium |

## Where the rules come from

A reference supports a practice. It does not set this tool's grade cut-offs unless it says so below.

| Area | Reference | Cut-offs |
| --- | --- | --- |
| Architecture | [DORA: loosely coupled teams and architecture](https://dora.dev/capabilities/loosely-coupled-teams/) | The practice is from the reference. The cut-offs between grades are this tool's. Loose coupling is from DORA; the questions asked are this tool's. |
| Scalability | None | This tool's own checklist. No published standard found. No single published standard; the questions are this tool's own checklist. |
| Repository structure | None | This tool's own checklist. No published standard found. No published standard; this is the tool's own checklist. |
| Documentation and licensing | None | This tool's own checklist. No published standard found. No published standard sets which files a repository must have; a licence matters once others install or reuse the tool. |
| Tests | [DORA: test automation](https://dora.dev/capabilities/test-automation/) | The cut-offs are this tool's own. DORA supports automated tests. Coverage is not measured for tools, so the grade uses how much test code exists next to the source, and whether the tests pass. |
| Type checking | [TypeScript: the strict option](https://www.typescriptlang.org/tsconfig/strict.html) | The cut-offs are this tool's own. The reference supports static type checking; whether JSDoc with a type checker counts is this tool's call (a tsconfig or jsconfig file). |
| Lint and conventions | None | This tool's own checklist. No published standard found. No published standard sets a lint requirement; this is the tool's own checklist. |
| File size | None | This tool's own checklist. No published standard found. No published standard sets file-length limits; 400 and 250 lines are this tool's choice. |
| Error handling | None | This tool's own checklist. No published standard found. No published standard; an empty catch block hides failures, so the tool counts them. |
| Security signals | None | This tool's own checklist. No published standard found. No single published standard; running shell commands and evaluating strings are the usual sources of command injection in Node tools, so the tool counts them for a person to review. |
| Supply chain | [OpenSSF Scorecard checks](https://github.com/ossf/scorecard/blob/main/docs/checks.md); [GitHub: secure use of Actions (pin to a full commit SHA)](https://docs.github.com/en/actions/reference/security/secure-use); [GitHub: Dependabot version updates](https://docs.github.com/en/code-security/concepts/supply-chain-security/dependabot-version-updates) | The practice is from the reference. The cut-offs between grades are this tool's. A lock file, an update tool and pinned build steps are from the references; how many separate the grades is this tool's. |
| CI and delivery | [DORA: test automation](https://dora.dev/capabilities/test-automation/); [DORA: continuous delivery](https://dora.dev/capabilities/continuous-delivery/) | The practice is from the reference. The cut-offs between grades are this tool's. Running tests on every change is from the references; the full checklist is this tool's. |

Every number above comes from a measurement; the evidence for each is in the `.scorecard.json` file next to this report.
