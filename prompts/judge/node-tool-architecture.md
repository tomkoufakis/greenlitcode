# Architecture of a Node.js command-line tool or library

## Question

Are the entry point, the logic and the input and output separated, so a piece can change or be reused without rewriting the rest? Is the public surface (commands, options, exports) small and consistent?

## Look for

- A thin entry point (the command-line parser or the package's index) that calls into modules, versus logic written inside the entry point.
- Modules with one job, with data passed in and results returned, versus modules that read files, print output and decide things in the same function.
- Whether input and output (files, network, the terminal, child processes) are kept at the edges, so the core logic can be tested without them.
- Whether the public surface is small and documented: the commands and options a user sees, or the functions a package exports. Look for options that overlap and names that are inconsistent.
- Whether configuration is data (files, profiles) or scattered through the code.
- Whether the README describes the layout and it matches the code.

## Grades

- A: A thin entry point, modules with one job, input and output at the edges, a small and consistent public surface, and a layout the README describes accurately.
- B: Sound structure with known gaps, such as a few modules that mix logic with input and output, or a public surface that has grown unevenly.
- C: Works, but will hurt as it grows. Logic is spread through the entry point or one large module, input and output are mixed into the logic, or the public surface is inconsistent.
- D: Pieces cannot be changed or tested alone, and a change in one place breaks others.
