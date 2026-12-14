# Architecture of a Node.js HTTP API

## Question

Are routes, business rules and data access separated, so one piece can change without rewriting the others? Where do access rules live?

## Look for

- Route files that are thin: they declare the URL, the input description and who may call it, then hand off to a function. Compare with routes that contain business rules, database calls and response formatting in one place.
- A clear place for business rules (services, domain modules) that does not depend on the web framework, so it can be tested and reused without starting a server.
- Data access kept in one layer, rather than database or third-party calls written inside route handlers.
- Cross-cutting concerns (authentication, error handling, logging, security headers) written once, as plugins, middleware or hooks, instead of repeated in each route.
- Whether access rules (who may do what to which record) live in one understandable place, or are scattered through handlers.
- Configuration read in one place, not `process.env` scattered through the code.
- Whether the README or docs describe the layout and it matches the code.
- For an API deployed as separate functions: whether the functions share code through modules rather than copies, and whether each has one job.

- If excerpts from an infrastructure repository are included (their scope is `infra`), count what they provide as part of the system: web firewall and rate rules, throttling, alarms, concurrency limits, separate environments. Say in `missing_evidence` what they do not show, for example whether a protection is switched on in every environment.

## Grades

- A: Thin routes, business rules and data access in separate layers, cross-cutting concerns written once, access rules in one place, and a layout the docs describe accurately.
- B: Sound structure with known gaps, such as a few handlers that mix rules and data access, or some repeated checks.
- C: Works, but will hurt as it grows. Business rules and data access are written inside handlers, cross-cutting concerns are repeated, or access rules are spread around.
- D: Pieces cannot be changed or tested alone, and a change in one place breaks others.
