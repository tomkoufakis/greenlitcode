# Scalability of a web application repository

## Question

What grows with users or data (loops over all rows, unbounded queries, work done inside a write)? What is the single bottleneck?

## Look for

- Work that touches every row of a table when one row changes: loops over all candidates, users or records, in triggers, functions or batch jobs.
- Work done synchronously inside a write transaction or a request that could instead be queued, scheduled or computed lazily.
- Queries without a limit, pagination or an index that matches the filter and sort.
- Whether list screens fetch everything and filter in the browser.
- Which component is shared by every user and cannot be scaled by adding instances (one database, one project, one queue).
- Any figure in the measured facts that bears on this, such as the number of indexes or functions. Do not treat a count as proof that something is missing.

## Grades

- A: Work per change is bounded and independent of table size, lists are paginated and indexed, heavy work is asynchronous, and the shared component has headroom or a documented path to scale.
- B: Mostly bounded, with one or two known hot spots that are unlikely to matter at the current scale.
- C: At least one path whose cost grows with the number of rows or users (for example recomputing results for every record when one input changes, or unpaginated lists), done in the foreground. Fine today, a problem as data grows.
- D: A design that will fail at a modest increase in load, such as a quadratic loop inside every write.
