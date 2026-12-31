# Changelog

All notable changes are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/).

## Unreleased

### Security

- Names read from a scorecard file are checked before they become part of a path. A crafted scorecard could make `judge` load a Markdown file from outside the prompt folder, and send it with `--send`, or write files outside the chosen output folder.
- Secrets written without quotes, as is usual in YAML, Dockerfiles, shell scripts and documents, are now redacted before the judge sees a file. So are quoted JSON keys, passwords in URLs, authorization headers and `name`/`value` pairs. References such as `${{ secrets.NAME }}` are kept. The names, token formats and safe values are listed in `config/redaction.json`.
- The `judge` dry run now also lists the prompt file used for each area.

## 0.1.0 (first public release)

### What it does

- Grades a code repository against a written rubric and writes a JSON file with every measurement and a Markdown report card, optionally as a PDF.
- Opens the report with a **development stage** (Prototype, Pilot-ready or Production-ready), gives each area a grade with a plain-language reason, and lists the next steps, each marked "Ask your AI assistant", "Needs an engineer" or "Your decision".
- **Before and after:** the `compare` command shows what changed between two runs of the same repository, and treats a one-step change in a judged area as normal variation.
- **Measured areas** come from scripts: file sizes, patterns in the code, CI configuration, test results, dependency audits (npm, pnpm and bun), first-load size, and Terraform and IAM patterns.
- **Judged areas** (architecture, scalability, security design, reliability) are graded by an LLM from bounded, secret-scrubbed excerpts. Every quote is checked against the excerpt, every number against the measurements, and each area is judged three times with the median used.

### Profiles

- `node-react`: React and Vite web apps.
- `node-api`: Node.js HTTP APIs (Fastify, Express, Koa, Hono, NestJS), including serverless ones.
- `node-tool`: plain Node.js tools and libraries.
- `supabase`: SQL migrations for Supabase or Postgres.
- `terraform-aws`: Terraform on AWS, with Lambda sources beside it.
- **Infrastructure credits:** `--infra <folder>` reads a separate Terraform repository, so rate limits, alarms and separate environments defined there count toward an API's grades, and the judge can read its files.
- **A profile that does not fit** (for example a C# repository) is never graded: the report says so, gives no grade and no stage.
- `--exclude <globs>` and the profiles' own skip lists leave copied-in or generated code out of the counts.

### Using it

- A Claude Code skill (`npm run install-skill`) and an `AGENTS.md` for other coding assistants drive the same commands, so a non-engineer can ask for a grade in plain words.
- Reports are written to a folder you choose, never into the repository being graded. The project's own tests and build run only with `--run-checks`.
- Every rule names where it comes from: a published reference, or a note that the cut-offs are this tool's own.

### Project

- MIT licence, a code of conduct, a security policy, issue forms, a pull request template, code owners, and a Developer Certificate of Origin check on every pull request.

### Not supported yet

- Languages other than JavaScript and TypeScript, Terraform and Supabase SQL, such as C#, Python, Go and Java. You can ask for yours with the "Support another kind of project" issue form.
