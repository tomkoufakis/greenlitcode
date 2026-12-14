# Security design of a Node.js HTTP API

## Question

Does every route check who the caller is and whether they may touch this particular record? Could one customer reach another's data by changing an ID?

## Look for

- Authentication applied by default (a global hook or plugin) so a new route is protected unless someone opts out, versus protection added route by route where one can be forgotten.
- For routes that take an ID in the URL or body, whether the code checks that the record belongs to the caller's account or organisation, not only that the caller is logged in.
- Role or permission checks for sensitive actions (administration, deletion, sharing, exports), and where they are written.
- What the API returns: whole database records, including fields the caller should not see, versus an explicit list of fields.
- How tokens and sessions are read and checked, including expiry, and whether errors reveal more than they should.
- Mass assignment: request bodies copied straight into a database record.
- Uploads and downloads: file type and size limits, and whether download links are scoped to the caller.
- Whether audit logging records who did what for sensitive actions.
- Any security test plans or reviews in the evidence, and what they show was found.

Quote the code that shows protection, and the code that shows a gap. If the evidence does not show how a route is protected, say so in `missing_evidence`; do not assume it is safe or unsafe.

- If excerpts from an infrastructure repository are included (their scope is `infra`), count what they provide as part of the system: web firewall and rate rules, throttling, alarms, concurrency limits, separate environments. Say in `missing_evidence` what they do not show, for example whether a protection is switched on in every environment.

## Grades

- A: Authentication is the default, every route that takes an ID checks ownership, roles guard sensitive actions, responses list their fields, and sensitive actions are logged.
- B: Sound, with known gaps, for example ownership checked in most but not all routes, or responses that include more fields than needed.
- C: Authentication exists but access to a record depends on each handler remembering to check. A customer could plausibly reach another's data.
- D: Routes without authentication that should have it, or no ownership checks, so the data of one customer is reachable by another.
