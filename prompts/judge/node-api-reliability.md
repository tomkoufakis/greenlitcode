# Reliability of a Node.js HTTP API

## Question

When a database, a third-party service or a network call is slow or down, does a request fail fast and cleanly, retry safely, or hang? Can a retried request create duplicates?

## Look for

- Timeouts on calls to databases and third parties, and a time limit on the request itself.
- Retries with a delay and a limit, versus no retries, or retries without limits that could pile up.
- Whether a retried write can create a duplicate (an idempotency key, a conditional write, a unique constraint), especially for payments, sharing, invitations and webhooks.
- Webhook handling: whether duplicates and out-of-order events are tolerated, and whether the receiver answers quickly and does the work later.
- Whether failures turn into a clear error response and a log with the cause, or into a hung request or a crash.
- What happens when a downstream service is down for a while: a fallback, a queue, a dead-letter queue, or lost work.
- Consistency across steps: a request that writes in two places, and what is left behind when the second write fails.
- Health checks, and whether the deployment shows alarms or error alerts.

- If excerpts from an infrastructure repository are included (their scope is `infra`), count what they provide as part of the system: web firewall and rate rules, throttling, alarms, concurrency limits, separate environments. Say in `missing_evidence` what they do not show, for example whether a protection is switched on in every environment.

## Grades

- A: Timeouts everywhere, bounded retries, writes that are safe to repeat, clear failure responses, and failed work that is kept for another try.
- B: Sound, with a few calls missing a timeout or a write that is not safe to repeat. Note which.
- C: Works while everything is healthy. Slow or failing dependencies hang requests, retries are missing, or repeated requests can create duplicates.
- D: A single failing dependency takes the service down, or work is silently lost.
