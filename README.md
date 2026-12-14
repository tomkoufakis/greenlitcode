# ratemycode

**Find out where your vibe-coded app really stands, and what to do next.**

ratemycode reads your code against a written set of engineering checks and gives you a plain-language report: your development stage (Prototype, Pilot-ready or Production-ready), a grade for each area with the reason, and a short list of what to fix first and who should fix it.

## Why this exists

AI coding tools let anyone build a working app. Getting from "it works on my screen" to something you can safely put in front of customers is a different job. It needs a test setup, a staging environment, safe handling of data, a database that will not fall over, and a way to change things without breaking them.

Engineers know that checklist and know how to ask a coding assistant for each item. If you are not an engineer, you do not know what to ask for. The assistant builds what you prompted and nothing more, and the app stays a prototype. Many vibe-coded apps stall at proof of concept for this reason, until someone with engineering experience steps in.

ratemycode supplies the missing checklist. It tells you where you are, what is missing, which steps you can hand to your coding assistant, and which need an engineer.

## What you get

- **Your stage:** Prototype, Pilot-ready or Production-ready, and what stands between you and the next one.
- **A grade for each area,** such as tests, security basics, environments and how well the design will cope with growth, each with a plain-language reason.
- **Next steps, in order,** each marked as "Ask your AI assistant", "Needs an engineer" or "Your decision".
- **A progress report** when you run it again after fixing things, showing what improved.

See it first: [a sample report](docs/examples/ratemycode.REPORT-CARD.md) ([PDF](docs/examples/ratemycode.REPORT-CARD.pdf)) and [a sample progress report](docs/examples/ratemycode.PROGRESS-REPORT.md) ([PDF](docs/examples/ratemycode.PROGRESS-REPORT.pdf)). The progress report is a labelled demonstration: its first run is a copy of this tool with some files removed, to show what the report looks like.

## Get started

You need [Claude Code](https://claude.com/claude-code) (strongly recommended) or another suitable coding assistant. You do not need to know how to use a terminal.

### 1. Install it (once)

Open Claude Code and paste this:

```text
Install the ratemycode Claude Code skill for me. Check that Node.js 22 or later and git are
installed; if one is missing, tell me how to install it and stop. Then clone
https://github.com/tomkoufakis/ratemycode.git into a folder next to my projects (ask me
where if unsure), run `npm install`, run `npm test`, and run `npm run install-skill`. Do not change
anything else. When it is done, tell me to start a new conversation and say "grade this repository".
```

When it finishes, start a new Claude Code conversation.

### 2. Grade your app

In a new conversation, paste this (change the folder):

```text
Use ratemycode to grade the project in <your project folder>. Put the reports in a new folder
next to it, not inside it. Ask me before you run the project's own tests or read code excerpts.
Tell me my development stage first, then the five most important next steps in plain language,
then offer me the report as a PDF.
```

Claude will ask for your permission before running your project's tests or reading short code excerpts. It takes a few minutes, and the judged areas use a fair amount of your Claude usage.

**Tip:** Claude Code may ask for permission many times in a row while it works, because each helper reads and writes files in your reports folder. To approve it once, choose "Yes, allow ... for this session" on the first prompt. To stop the prompts for good, type `/permissions` in Claude Code and allow reading and writing in your reports folder only.

### 3. Run it again after you fix things

```text
Compare this run with my previous ratemycode run and show me what improved.
```

### Using a different assistant

The install step above is for Claude Code. With another coding assistant, clone this repository, then paste this (change the folders):

```text
Read AGENTS.md in <the ratemycode folder> and follow it to grade the project in <your project folder>.
Put the reports in a new folder next to the project, not inside it. Ask me before running the
project's own tests. Tell me my development stage first, then the five most important next steps in plain language.
```

## What to trust

- **Measured areas** (tests, CI, dependencies, file size and similar) come from scripts, so running them twice gives the same answer.
- **Judged areas** (design questions such as architecture and scalability) are an AI's opinion from short code excerpts. Every claim must quote real code, and the report says when the AI's runs disagree. Treat them as a draft to review.
- **Your code stays where it is.** Reports are written to a folder you choose, never into your project, and nothing in your project is changed. Your project's own tests run only if you say yes. Only the Claude conversation you are already in sees the code excerpts, with secrets removed.
- **It is not a security audit** or a guarantee. It is a consistent snapshot of where your code stands and the most useful next steps.

## For engineers and assistants

- [Command-line reference](docs/COMMAND-LINE.md): options, the LLM judge, before and after, PDF, configuration and limits.
- [Profiles](docs/PROFILES.md): how grades are decided, and how to write a profile for another stack.
- [Several repositories as one system](docs/SYSTEMS.md).
- [CONTRIBUTING.md](CONTRIBUTING.md): how the repository is organised and how to change it.
- If you are an AI assistant asked to use this repository, read [AGENTS.md](AGENTS.md) first. Claude Code users also have [the skill](skills/ratemycode/SKILL.md).

## License

[MIT](LICENSE). Copyright (c) 2026 Tom Koufakis.
