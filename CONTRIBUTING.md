# Contributing

## Setup

```sh
npm install
npm test
```

Needs Node.js 22 or later and `git`.

## Before you open a pull request

Run all three. CI runs the same ones:

```sh
npm run lint         # ESLint
npm run typecheck    # JSDoc types, checked by TypeScript
npm test             # unit tests; none of them call the API
```

## How the repository works

- **Profiles** (`profiles/*.json`) hold the rubric: which measurements to take and how results become grades. A change to a profile can move grades, so say in the pull request what changed when you re-run a repository you already have a report for.
- **Every area names a source** for its rules: a published reference, or a note that the cut-offs are this tool's own. A new area needs one, and `npm test` fails without it.
- **Collectors** (`src/collectors/`) take measurements and return metrics and evidence. Reports only ever print numbers that a collector produced.
- **Judge prompts** (`prompts/judge/`) each have a question, what to look for, and the grade definitions. Do not add a prompt without an evidence selection in its profile.
- **Tests** go in `test/`, next to the behaviour they check. Tests must not call the Anthropic API or need network access. The judge is tested with recorded answers.

## Instructions for assistants

`AGENTS.md` tells any coding assistant how to grade a repository with this tool. `CLAUDE.md` imports it and adds the Claude Code parts. Keep tool-neutral instructions in `AGENTS.md`, and keep it in step with `skills/ratemycode/SKILL.md`; a test checks that both only use commands and options the CLI has.

## Commits and pull requests

- Work on a feature branch and open a pull request. Do not commit to `main`.
- Feature branches follow the naming convention feature/<INITIALS>-<DESCRIPTION>
- Keep project names out of code, profiles and the README. Examples use generic names.
- Describe what changed and why in a sentence or two. Mention any grade that moves.

## Layout

```
profiles/         rubric per stack
systems/          example system manifest
prompts/judge/    one prompt per judged area, and the shared system prompt
src/collectors/   one module per kind of measurement
src/judge/        evidence selection, answer checks, providers
src/              runner, renderer, CLI
scripts/          install-skill, which links the Claude Code skill
docs/             reference pages and sample reports
test/             node:test suites
```
