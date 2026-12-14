# Scalability of a Node.js command-line tool or library

## Question

What happens with much larger input than the author tried: whole files or datasets read into memory, work repeated per item, no streaming or limits, shell calls per item?

## Look for

- Reading whole files or whole directory trees into memory at once, with no limit, when the input could be large.
- Work done once per item that scans the whole set again each time (a loop inside a loop over the same data).
- Synchronous calls (file reads, child processes) inside loops over many items, and a new process started for each item.
- Missing limits or timeouts on external calls, and output built up in memory before it is written.
- Whether the code streams or processes in chunks where input can grow, and whether it says what size it is meant for.
- Anything in the measured facts that bears on size, such as the number of files or the largest file.

## Grades

- A: Memory and time grow in step with the input, large inputs are streamed or chunked, external calls have limits, and the intended size is stated.
- B: Mostly bounded, with one or two paths that would struggle at a much larger size.
- C: At least one path whose cost grows faster than the input, such as repeated scans or a process per item, or whole inputs held in memory with no limit.
- D: A design that fails at a modest increase in input.
