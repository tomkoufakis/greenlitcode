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

`AGENTS.md` tells any coding assistant how to grade a repository with this tool. `CLAUDE.md` imports it and adds the Claude Code parts. Keep tool-neutral instructions in `AGENTS.md`, and keep it in step with `skills/greenlitcode/SKILL.md`; a test checks that both only use commands and options the CLI has.

## Code of conduct

Be kind. Everyone taking part is expected to follow the [code of conduct](CODE_OF_CONDUCT.md). The issue forms and the pull request template each ask you to confirm that you have read it, and a pull request is checked for that box before it can be merged.

## Issues

Use the issue templates: a bug report, a feature request, or a request to support another kind of project. Please do not paste code, reports or file names from private repositories into an issue; describe the problem with invented names or a small example. Security problems go through [private vulnerability reporting](SECURITY.md), not an issue.

## Signing off your commits (DCO)

This project uses the [Developer Certificate of Origin](https://developercertificate.org/). By signing off a commit, you state that you wrote the change, or have the right to submit it, under this project's MIT licence. There is nothing to sign or send: add `-s` when you commit.

```sh
git commit -s -m "Describe the change"
```

This adds a line to the commit message, using your Git name and email:

```text
Signed-off-by: Your Name <you@example.com>
```

Every commit in a pull request needs one, and a check fails the pull request if one is missing. To add it afterwards, run `git commit --amend -s` for the last commit, or `git rebase --signoff main` for several, and push again. Commits made by Dependabot are exempt. A sign-off is not a signature: it does not need a GPG key.

## Commits and pull requests

- `main` is protected: nobody pushes to it. Every change comes in as a pull request, and the maintainer reviews and approves each one before it is merged.
- Fork the repository (or, if you have access, work on a branch) and open a pull request. The template lists what a reviewer will check.
- Keep project names out of code, profiles, tests and the README. Tests and examples use invented names only, never a real project, company, person, customer or secret.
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
