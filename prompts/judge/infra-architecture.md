# Architecture of a Terraform repository

## Question

How are the pieces divided and connected, and what would a second environment or a second team require changing?

## Look for

- How the pieces are divided: one root module of flat files, or modules with inputs and outputs.
- How application code reaches production: built and shipped by the infrastructure pipeline, or by its own pipeline.
- How many environments the code can express, and what would have to change to add one (names hard-coded, one state file, one variables file).
- Dependencies on things outside the repository: a database or SaaS project whose schema is owned elsewhere, values set by hand in a console, resources adopted with import blocks.
- Whether the repository documents how the parts fit (README, diagram) and whether the documentation matches the code.

## Grades

- A: Clear boundaries (modules or well-separated files), code deployed independently of infrastructure, environments expressed as inputs, external dependencies explicit and checked.
- B: Sound structure with some coupling, for example flat files that are easy to read but not reusable, or one environment that could be parameterised with modest effort.
- C: Application code and infrastructure ship together, names and settings are tied to one environment, and external dependencies are implicit. It works for one team and one environment.
- D: Pieces cannot be changed independently, and a routine change risks unrelated resources.
