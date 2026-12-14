# Architecture of a web application repository

## Question

Is there a tier between the browser and the data store? Where do business rules and access control live, and could one piece be moved out without rewriting its callers?

## Look for

- Whether the browser code talks to the database or a vendor backend directly, or goes through an application API that this team owns.
- Where rules such as scoring, matching, pricing, workflow state and permissions are implemented: in application code that has unit tests, in database functions and triggers, or in policies.
- Whether data access is behind a small number of modules (a data layer), or spread across screens and components.
- Whether a rule written in the database or a vendor feature could be replaced without changing every caller: is there a seam (an interface, a function boundary, an API contract)?
- Single points of vendor lock-in, and whether that choice is written down as deliberate.
- Whether the repository holds more than one deployable (for example an app and a public site), and how they are kept apart.

## Grades

- A: A clear layering. Business rules are in tested application code or a documented, tested database layer. Access control is enforced in a tier the team can test. Callers depend on a boundary, and a piece could be moved out behind it.
- B: Sound structure with known gaps. Rules are mostly in one place and reasonably tested, but some logic sits in the wrong layer or a boundary is thin.
- C: It works, but structure will hurt as the team or load grows. The browser depends directly on the data store for many operations, important rules live where they cannot easily be tested or moved, or one vendor is the application. Nothing documents that this is intended.
- D: Rules, access control and data access are tangled so that a change in one place breaks others, or security depends on code the team cannot test.
