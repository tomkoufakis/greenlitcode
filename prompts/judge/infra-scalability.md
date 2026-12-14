# Scalability of a Terraform repository

## Question

Which parts are managed and elastic, and which have a fixed cap (batch windows, shared database, unthrottled third-party calls)?

## Look for

- Managed, elastic services (API gateways, functions, object storage) versus components with a fixed size or a fixed time window.
- Scheduled jobs that process a growing set in one run with a hard timeout, and how they would behave as the set grows.
- Calls to paid or rate-limited third parties (AI models, email, scraping) and whether they are limited by concurrency settings, queues, quotas or per-user limits.
- Throttling on public routes, and which routes have none.
- Reserved or limited concurrency on functions, and whether one function could use the account's whole pool.
- A shared dependency that every function uses (one database or project), which becomes the bottleneck for all of them.

## Grades

- A: Elastic parts are used, batch jobs are chunked or queued, third-party and model calls are bounded, public routes are throttled, and the shared dependency has headroom.
- B: Mostly elastic with one or two known caps that are far from current use.
- C: At least one fixed cap or unbounded spend path that will bind as usage grows, such as a batch job near its timeout or uncapped model calls.
- D: A cap that is close to current use, or a path where a burst causes failures or runaway cost.
