# Several repositories as one system

This is the advanced mode: one report for a group of repositories that make up one system. For a single repository, see the [command-line reference](COMMAND-LINE.md).

A system manifest lists repositories and a profile for each. It adds checks across repositories, for example whether the code in one repository calls database names that another repository defines. See [systems/example.json](../systems/example.json).

```sh
node src/cli.mjs system --manifest path/to/system.json --run-checks --out ../scorecards
```

The manifest is a configuration file that you write; nothing generates it. Its fields:

| Field | Meaning |
| --- | --- |
| `name`, `version` | Identify the system and the manifest. Both are recorded in the report. |
| `repos[]` | Each repository: a `key` used in metric names, a `path` (relative to the manifest), an optional `appDir`, and the `profiles` to apply. `overrides` changes a collector's options for that repository. |
| `contract` | The cross-repository check. `provider` is the repository and SQL globs that define database names. `consumers` are the repositories and globs whose code calls them. `ci` and `types` say how to detect that the provider's CI applies migrations and shares generated types. `ignore` lists names to skip. |
| `areas[]` | Areas graded across the repositories, with the same rules and caps as a profile. Metrics are named `contract.<metric>` or `<repo key>:<namespace>.<metric>`. |

Keep your real manifest outside this repository; [systems/example.json](../systems/example.json) shows the shape.

## Drafting a manifest with an LLM

An LLM can draft the manifest from file listings alone. It needs no source code, so nothing sensitive has to be pasted.

1. For each repository, run `git ls-files` and keep the output. For a large repository, `git ls-files | head -300` is enough.
2. Note which repository defines the database (its SQL migrations) and which repositories call it.
3. Paste the prompt below, with `systems/example.json` and the listings filled in, into any LLM.
4. Save the JSON outside this repository and run `node src/cli.mjs system --manifest <file> --out <dir>`.
5. Check the result: `contract.consumerRefs` in the scorecard JSON should not be 0, and the evidence should list names you recognise. A zero means the consumer globs match no files. The tool rejects a manifest that names a profile or repository that does not exist.

```text
Write a greenlitcode system manifest. Use the example manifest below as the exact
schema; change values only. Output the JSON in one code block, then a short list of
any value you were unsure of. Use only paths that appear in the file listings; do not
invent any.

Repositories (key, path relative to the manifest file, app sub-folder if any, profiles
chosen from node-react, supabase, terraform-aws):
<list>

Database contract:
- provider repository, and the glob of its SQL migration files: <...>
- consumer repositories, and globs of the source files that call the database
  (exclude tests and node_modules): <...>
- a regex matching the provider's CI step that applies migrations, or "none": <...>
- a glob for generated database types, or "none": <...>

Example manifest:
<paste systems/example.json>

File listings:
<repository key>:
<paste git ls-files output>
```
