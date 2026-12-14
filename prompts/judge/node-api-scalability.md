# Scalability of a Node.js HTTP API

## Question

What happens with many more users, rows and requests than today: lists without limits, work repeated per item, state kept in memory, slow calls inside a request?

## Look for

- List endpoints that return everything, versus endpoints with a page size, a maximum and a cursor or offset.
- Work done once per row inside a loop (a database or network call per item), where one batched call would do.
- Filtering and sorting done in application memory after loading everything, instead of in the query or index.
- State kept in the process (caches, sessions, counters, queues in memory). It breaks as soon as there is more than one instance, or when a serverless function is recycled.
- Slow or unbounded work inside a request: large files read whole into memory, long calls to third parties with no timeout, report generation done while the caller waits.
- Whether background or heavy work is moved to a queue or a separate worker.
- Database access patterns that cannot use an index, scans of whole tables, and unbounded growth of a table or an item.
- Connection handling: a new connection per request, or no limit on concurrent calls to a downstream service.
- What the deployment shows about concurrency limits and scaling, if it is in the evidence.

- If excerpts from an infrastructure repository are included (their scope is `infra`), count what they provide as part of the system: web firewall and rate rules, throttling, alarms, concurrency limits, separate environments. Say in `missing_evidence` what they do not show, for example whether a protection is switched on in every environment.

## Grades

- A: Lists are bounded, work is batched, no state is held in the process, heavy work is moved out of the request, and limits are stated or enforced.
- B: Sound, with a few paths that would struggle at much larger sizes. Note which.
- C: Works at today's size, but several paths grow with the data: unbounded lists, per-item calls, in-memory state or heavy work inside requests.
- D: Already near a limit, or one request can take the service down.
