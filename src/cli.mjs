#!/usr/bin/env node
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { scorecardFor, scorecardForSystem } from './run.mjs'
import { renderRepo, renderSystem } from './render.mjs'
import { renderComparison } from './compare.mjs'
import { parseArgs } from './args.mjs'
import { fileNamePart } from './lib/names.mjs'
import { markdownToHtml, findBrowser, htmlToPdf, openFile } from './pdf.mjs'

function readCard(file) {
  let card
  try { card = JSON.parse(readFileSync(file, 'utf8')) } catch (e) {
    if (e.code === 'ENOENT') throw new Error(`scorecard file not found: ${path.resolve(file)}\nCreate it first with: node src/cli.mjs repo --path <repo> --profile <name> --out <dir>`, { cause: e })
    throw e
  }
  // Both become part of the name of the report that is written.
  fileNamePart(card.meta?.repo, 'Scorecard repository name')
  fileNamePart(card.meta?.date, 'Scorecard date')
  return card
}
import { planJudging, describePlan, writePromptPack, judgeCard, DEFAULT_REPEATS } from './judge/judge.mjs'
import { anthropicProvider, answersProvider } from './judge/providers.mjs'

const USAGE = `greenlitcode

  node src/cli.mjs repo   --path <repo> --profile <name[,name]> [--app-dir <dir>] [--run-checks] [--exclude <globs>] [--infra <folder>] [--answers <file> | --send] [--bar B-] --out <dir>
  node src/cli.mjs system --manifest <file.json> [--base <dir>] [--run-checks] --out <dir>
  node src/cli.mjs render <scorecard.json>
  node src/cli.mjs compare --before <scorecard.json> --after <scorecard.json> [--bar B-] [--note <text>] --out <dir>
  node src/cli.mjs pdf    --report <report.md> [--pdf-out <file.pdf>] [--open]
  node src/cli.mjs judge  --scorecard <file> --path <repo> [--app-dir <dir>] [--infra <folder>] [--repeats 3] [--model <id>]
                          [--prompt-pack <dir> | --answers <file> | --send --out <dir>]

Reports are written to --out, which is required. Keep real reports outside this repository.
Without --run-checks nothing from the target repo is executed: only its tracked files are read.

judge shows what it WOULD send and stops, unless you pass --send (calls the Anthropic API; excerpts of the repo leave this
machine, with recognised secrets scrubbed and key files never included; --prompt-pack shows the exact text), --answers (replays recorded answers) or --prompt-pack
(writes prompts for you to run by hand).`

/** Judges a repo scorecard with recorded answers (--answers) or the API (--send). Repeats default to the number of recorded answers. */
async function judgeFlow(card, flags, repoPath, appDir) {
  const recorded = flags.answers ? JSON.parse(readFileSync(flags.answers, 'utf8')) : null
  const meta = recorded?._meta ?? null   // who produced recorded answers: { model, by, skill }
  if (recorded) delete recorded._meta
  const repeats = flags.repeats ? Number(flags.repeats) : recorded ? Math.max(1, ...Object.values(recorded).map(l => l.length)) : DEFAULT_REPEATS
  const plan = planJudging(card, { repoPath, appDir, infraPath: flags.infra ?? '' })
  const model = flags.model ?? 'claude-opus-5-5'
  const provider = recorded ? answersProvider(recorded) : await anthropicProvider({ model })
  return judgeCard(card, { plan, provider, repeats, model: recorded ? (meta?.model ?? 'recorded') : model, meta })
}

function write(outDir, name, card, markdown) {
  mkdirSync(outDir, { recursive: true })
  const json = path.join(outDir, `${name}.scorecard.json`)
  const md = path.join(outDir, `${name}.REPORT-CARD.md`)
  writeFileSync(json, JSON.stringify(card, null, 2) + '\n')
  writeFileSync(md, markdown)
  console.log(`${card.overall.grade ?? 'not graded'}  ${md}`)
}

function outDir(flags) {
  if (!flags.out) throw new Error('--out <dir> is required: say where the report files should be written')
  return flags.out
}

let parsed
try { parsed = parseArgs(process.argv.slice(2)) } catch (e) { console.error(`error: ${e.message}`); process.exit(2) }
const { cmd, flags, positional } = parsed
try {
  if (cmd === 'repo') {
    if (!flags.path || !flags.profile) throw new Error('repo needs --path and --profile')
    const out = outDir(flags) // checked before any measurement or paid call
    const exclude = flags.exclude ? String(flags.exclude).split(',').map(s => s.trim()).filter(Boolean) : []
    let card = scorecardFor({ repoPath: flags.path, profileNames: flags.profile.split(','), appDir: flags.appDir ?? '', runChecks: !!flags.runChecks, exclude, infraPath: flags.infra ?? '' })
    if (flags.answers || flags.send) card = await judgeFlow(card, flags, flags.path, flags.appDir ?? '')
    write(out, `${card.meta.repo}-${card.meta.date}`, card, renderRepo(card, { bar: flags.bar ?? 'B-' }))
  } else if (cmd === 'system') {
    if (!flags.manifest) throw new Error('system needs --manifest')
    const card = scorecardForSystem({ manifestPath: flags.manifest, baseDir: flags.base ?? path.dirname(path.resolve(flags.manifest)), runChecks: !!flags.runChecks })
    const out = outDir(flags)
    write(out, `${card.meta.system}-system-${card.meta.date}`, card, renderSystem(card))
    for (const [key, c] of Object.entries(card.cards)) write(out, `${key}-${c.meta.repo}-${c.meta.date}`, c, renderRepo(c, { bar: flags.bar ?? 'B-' }))
  } else if (cmd === 'judge') {
    if (!flags.scorecard || !flags.path) throw new Error('judge needs --scorecard and --path')
    const card = readCard(flags.scorecard)
    if (card.kind !== 'repo') throw new Error('judge works on repo scorecards; system-level judging is not built yet')
    const repeats = flags.repeats ? Number(flags.repeats) : DEFAULT_REPEATS
    const plan = planJudging(card, { repoPath: flags.path, appDir: flags.appDir ?? card.meta.appDir ?? '', infraPath: flags.infra ?? '' })
    if (flags.promptPack) {
      for (const f of writePromptPack(plan, flags.promptPack)) console.log(`wrote ${f}`)
    } else if (!flags.send && !flags.answers) {
      console.log(`Dry run: nothing was sent. ${plan.filter(p => !p.skipped).length} areas would be judged:\n${describePlan(plan, repeats).join('\n')}`)
      console.log('\nRe-run with --send to call the API, --answers <file> to replay answers, or --prompt-pack <dir> to run by hand.')
    } else {
      const out = outDir(flags) // checked before any paid call
      const judged = await judgeFlow(card, flags, flags.path, flags.appDir ?? card.meta.appDir ?? '')
      write(out, `${card.meta.repo}-${card.meta.date}.judged`, judged, renderRepo(judged, { bar: flags.bar ?? 'B-' }))
    }
  } else if (cmd === 'pdf') {
    if (!flags.report) throw new Error('pdf needs --report <a .REPORT-CARD.md file>')
    const md = readFileSync(flags.report, 'utf8')
    const pdf = flags.pdfOut ?? flags.report.replace(/\.md$/i, '') + '.pdf'
    htmlToPdf(markdownToHtml(md, { title: path.basename(flags.report, '.md') }), pdf, { browser: findBrowser() })
    console.log(`wrote ${pdf}`)
    if (flags.open) openFile(pdf)
  } else if (cmd === 'compare') {
    const before = readCard(flags.before ?? '')
    const after = readCard(flags.after ?? '')
    const dir = outDir(flags)
    mkdirSync(dir, { recursive: true })
    const file = path.join(dir, `${after.meta.repo}-${before.meta.date}-to-${after.meta.date}.PROGRESS-REPORT.md`)
    writeFileSync(file, renderComparison(before, after, { bar: flags.bar ?? 'B-', note: flags.note }))
    console.log(file)
  } else if (cmd === 'render') {
    const card = JSON.parse(readFileSync(positional[0], 'utf8'))
    process.stdout.write(card.kind === 'system' ? renderSystem(card) : renderRepo(card, { bar: flags.bar ?? 'B-' }))
  } else {
    console.log(USAGE)
    process.exit(cmd ? 1 : 0)
  }
} catch (e) {
  console.error(`error: ${e.message}`)
  process.exit(2)
}
