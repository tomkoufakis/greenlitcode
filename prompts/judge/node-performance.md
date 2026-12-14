# Performance of a web application repository

## Question

How large is the first-load bundle, is route code split, and is there a budget or measurement in CI?

## Look for

- Route-level code splitting (lazy routes, dynamic imports) and how libraries are grouped into chunks.
- Large dependencies loaded on the first page.
- Fonts, images and other static assets: sizes, formats, caching headers (long-lived cache for hashed files, revalidation for the HTML entry).
- Compression and caching settings in the web server configuration.
- A performance budget, Lighthouse run, or bundle-size check in CI, or real-user monitoring.

Note: the measured facts may include `bundle.*` values: the compressed size of the files loaded on first visit, the number of JavaScript files and the largest one. Use them when present, and do not re-estimate them. If they are absent, the build was not measured: say so in missing_evidence and set confidence to "low". Do not estimate a size.

## Grades

- A: First load is small for the app's purpose, routes are split, assets are cached correctly, and a budget or measurement in CI prevents regressions.
- B: Routes are split and caching is sound, but nothing measures or limits size over time.
- C: Little or no splitting, or a heavy first load, with no measurement.
- D: Large first load, no splitting and no caching strategy.
