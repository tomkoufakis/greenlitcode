# Security policy

## Reporting a vulnerability

Please report security problems privately, not in a public issue. Use GitHub's private vulnerability reporting for this repository (Security tab, "Report a vulnerability"). Include what you found, how to reproduce it, and the version or commit.

## What to expect

You will get an acknowledgement, and an update once the report has been looked at. Fixes are published with a note on what was affected.

## Things worth knowing when you use the tool

- **`--run-checks` runs the target repository's own scripts** (its tests, `npm audit`, its build). Use it only on code you trust.
- **`judge --send` sends excerpts of the repository to the Anthropic API.** Secrets are redacted and key files (such as `.env`, `*.tfvars`, `*.pem`, Terraform state) are never sent, but check the dry run first: it lists every file that would be sent.
- **Reports describe weaknesses in the code they grade.** Keep them out of public places.
