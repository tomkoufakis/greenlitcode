# Security design of a Terraform repository

## Question

Are data stores private, encrypted and versioned? Is access logged, are secrets kept out of code, and is the public surface limited and throttled?

## Look for

- Storage buckets: public-access block, encryption, versioning, bucket policies that deny insecure transport or unscanned objects, object lock where an audit trail is required.
- Who can read sensitive data and logs, and how that access is granted (roles, multi-factor requirement).
- Audit logging: what is recorded, where it is kept, how long, and whether it can be altered.
- Secrets: stored in a secrets service or parameter store and read at run time, versus values in code or variables.
- The public surface: which endpoints are internet-facing, authentication on them, rate limits, a web application firewall, and whether default endpoints that bypass controls are turned off.
- Encryption keys: default service keys or customer-managed keys.
- Anything the measured facts show about wildcard principals or resources; check the excerpts to see whether each is a deny rule or a narrow read-only grant before counting it against the design.

## Grades

- A: Private, encrypted, versioned storage; tamper-evident audit logging with restricted readers; no secrets in code; a limited, throttled public surface; remaining gaps are minor and documented.
- B: Sound, with a few clear gaps (for example no firewall in front of a public API, or default keys where the data warrants customer-managed keys).
- C: Several important controls are missing or inconsistent.
- D: Sensitive data is exposed, secrets are in code, or access is not logged.
