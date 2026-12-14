# Reliability and recovery of a Terraform repository

## Question

What happens on a partial failure or a bad release: retries, dead-letter queues, rollback, restore of state and data, manual steps outside code?

## Look for

- Retries and dead-letter handling for scheduled and event-driven functions; what happens to a failed run.
- Alarms or notifications that would tell someone a job did not run. A job that deletes data or exports an audit log failing silently is a serious gap.
- Rollback of a bad release: can an earlier version be restored quickly, or does it need a full infrastructure apply?
- Protection of stateful resources (prevent_destroy, versioning, backups) and any note on restoring state or data.
- Manual steps outside the code (a secret set by hand in a console, a role created by hand). A rebuild from code alone would be incomplete.
- Regions and failure domains: one region or several.
- Failure of the pipeline partway through an apply.

## Grades

- A: Failed work is retried or parked and alerted, rollback is quick and documented, stateful resources are protected and restorable, and a full rebuild from code is possible.
- B: Sound, with some jobs lacking alerts or retries, or a rollback path that works but is slow.
- C: Failures in important jobs can go unnoticed, rollback needs a full redeploy, and some setup lives outside code.
- D: A routine failure can lose data or leave the system broken with no signal.
