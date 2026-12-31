// Report card Markdown -> HTML -> PDF. No dependencies: a small converter for the Markdown the reports use,
// and the print-to-PDF function of an installed Chrome, Chromium or Edge.
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const escapeHtml = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** Inline Markdown: `code`, **bold**, [text](url). Text is escaped first; only http(s) and relative links are kept. */
export function inline(text) {
  const spans = []
  const stash = html => `\uE000${spans.push(html) - 1}\uE000`
  let s = text.replace(/`([^`]+)`/g, (_, code) => stash(`<code>${escapeHtml(code)}</code>`))
  s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label, url) =>
    /^(https?:\/\/|[#./\w-])/i.test(url) && !/^javascript:/i.test(url)
      ? stash(`<a href="${escapeHtml(url)}">${escapeHtml(label)}</a>`)
      : escapeHtml(label))
  s = escapeHtml(s).replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
  return s.replace(/\uE000(\d+)\uE000/g, (_, i) => spans[Number(i)])
}

const splitRow = line => line.trim().replace(/^\|/, '').replace(/\|$/, '').split(/(?<!\\)\|/).map(c => c.trim().replace(/\\\|/g, '|'))
const isSeparator = line => /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?\s*$/.test(line)

/** A grade cell such as "B+" or "C (judged)" gets a colour class so the table can be scanned. */
const gradeClass = cell => {
  const m = cell.match(/^([A-D])[+-]?(?:\s*\(judged\))?$/)
  return m ? ` class="grade-${m[1].toLowerCase()}"` : ''
}

const CSS = `
@page { size: A4; margin: 14mm 12mm; }
body { font: 10pt/1.45 -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; color: #1a1a1a; }
h1 { font-size: 20pt; margin: 0 0 6pt; } h2 { font-size: 14pt; margin: 18pt 0 6pt; border-bottom: 1px solid #ccc; padding-bottom: 3pt; page-break-after: avoid; }
h3 { font-size: 11pt; margin: 12pt 0 4pt; } p { margin: 5pt 0; } ul { margin: 5pt 0 5pt 16pt; padding: 0; }
table { border-collapse: collapse; width: 100%; margin: 6pt 0 10pt; font-size: 8.5pt; }
th, td { border: 1px solid #d0d0d0; padding: 4pt 5pt; vertical-align: top; text-align: left; }
th { background: #f1f1f1; } tr { page-break-inside: avoid; }
code { font: 8.5pt Consolas, "SFMono-Regular", Menlo, monospace; background: #f3f3f3; padding: 0 2pt; border-radius: 2pt; }
pre { font: 8.5pt Consolas, Menlo, monospace; background: #f3f3f3; padding: 6pt; white-space: pre-wrap; }
a { color: #1a55a3; text-decoration: none; }
td.grade-a, td.grade-b { background: #e6f4ea; font-weight: 600; white-space: nowrap; }
td.grade-c { background: #fff4d6; font-weight: 600; white-space: nowrap; }
td.grade-d { background: #fde2e1; font-weight: 600; white-space: nowrap; }
`

/** Converts the Markdown subset the reports use: headings, paragraphs, bullet lists, tables, code fences, inline marks. */
export function markdownToHtml(md, { title = 'Report card' } = {}) {
  const lines = md.replace(/\r\n/g, '\n').split('\n')
  const out = []
  let i = 0
  while (i < lines.length) {
    const line = lines[i]
    if (!line.trim()) { i++; continue }
    const heading = line.match(/^(#{1,4})\s+(.*)$/)
    if (heading) { out.push(`<h${heading[1].length}>${inline(heading[2])}</h${heading[1].length}>`); i++; continue }
    if (line.startsWith('```')) {
      const code = []
      for (i++; i < lines.length && !lines[i].startsWith('```'); i++) code.push(lines[i])
      i++
      out.push(`<pre>${escapeHtml(code.join('\n'))}</pre>`)
      continue
    }
    if (line.trim().startsWith('|') && i + 1 < lines.length && isSeparator(lines[i + 1])) {
      const head = splitRow(line)
      const rows = []
      for (i += 2; i < lines.length && lines[i].trim().startsWith('|'); i++) rows.push(splitRow(lines[i]))
      out.push('<table>', `<thead><tr>${head.map(h => `<th>${inline(h)}</th>`).join('')}</tr></thead>`, '<tbody>',
        ...rows.map(r => `<tr>${r.map(c => `<td${gradeClass(c)}>${inline(c)}</td>`).join('')}</tr>`), '</tbody>', '</table>')
      continue
    }
    if (/^\s*[-*]\s+/.test(line)) {
      const items = []
      for (; i < lines.length && /^\s*[-*]\s+/.test(lines[i]); i++) items.push(lines[i].replace(/^\s*[-*]\s+/, ''))
      out.push('<ul>', ...items.map(t => `<li>${inline(t)}</li>`), '</ul>')
      continue
    }
    const para = []
    for (; i < lines.length && lines[i].trim() && !/^(#{1,4}\s|```|\s*[-*]\s+|\s*\|)/.test(lines[i]); i++) para.push(lines[i].trim())
    out.push(`<p>${inline(para.join(' '))}</p>`)
  }
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title>
<style>${CSS}</style></head><body>
${out.join('\n')}
</body></html>
`
}

const WINDOWS = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe'
]
const MAC = ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', '/Applications/Chromium.app/Contents/MacOS/Chromium']
const LINUX = ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge']

/** The browser to print with: $BROWSER_PATH if set, else the first Edge, Chrome or Chromium found. Null if none. */
/** @param {any} options */
export function findBrowser(options = {}) {
  const { env = process.env, platform = process.platform, exists = existsSync, which = name => spawnSync('which', [name], { encoding: 'utf8' }) } = options
  if (env.BROWSER_PATH) return exists(env.BROWSER_PATH) ? env.BROWSER_PATH : null
  const fixed = platform === 'win32' ? WINDOWS : platform === 'darwin' ? MAC : []
  const hit = fixed.find(p => exists(p))
  if (hit) return hit
  if (platform === 'win32' || platform === 'darwin') return null
  for (const name of LINUX) {
    const r = which(name)
    if (r.status === 0 && r.stdout.trim()) return r.stdout.trim().split('\n')[0]
  }
  return null
}

/** Waits until the file exists, up to `ms` milliseconds. */
function waitForFile(file, ms) {
  const end = Date.now() + ms
  while (!existsSync(file) && Date.now() < end) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100)
}

/** Prints an HTML string to a PDF file with a headless browser. `run` is injectable so tests need no browser. */
/** @param {any} options */
export function htmlToPdf(html, pdfPath, options = {}) {
  const { browser, run = spawnSync } = options
  if (!browser) throw new Error('No Chrome, Chromium or Edge found to print the PDF. Install one, or set BROWSER_PATH to its full path.')
  const dir = mkdtempSync(path.join(os.tmpdir(), 'scorecard-pdf-'))
  const htmlPath = path.join(dir, 'report.html')
  writeFileSync(htmlPath, html)
  const res = run(browser, [
    '--headless', '--disable-gpu', '--no-pdf-header-footer', `--user-data-dir=${path.join(dir, 'profile')}`,
    `--print-to-pdf=${path.resolve(pdfPath)}`, pathToFileURL(htmlPath).href
  ], { encoding: 'utf8', timeout: 120000 })
  // Some browsers hand control back a moment before the file is on disk, so give it a few seconds.
  if (!res.error && res.status === 0) waitForFile(pdfPath, options.waitMs ?? 15000)
  if (res.error || res.status !== 0 || !existsSync(pdfPath)) {
    throw new Error(`The browser did not produce the PDF${res.error ? `: ${res.error.message}` : res.stderr ? `: ${String(res.stderr).trim().split('\n').slice(-2).join(' | ')}` : ''}`)
  }
  return pdfPath
}

/** Opens a file with the system's default program. No shell is involved, so a file name can never run a command. */
/** @param {any} options */
export function openFile(file, options = {}) {
  const { platform = process.platform, run = spawnSync, env = process.env } = options
  if (platform === 'win32') {
    // The full path, so that an explorer.exe in the current folder is not picked up. Quoted, because Explorer splits on commas.
    return run(path.win32.join(env.SystemRoot ?? 'C:\\Windows', 'explorer.exe'), [`"${path.resolve(file)}"`], { windowsVerbatimArguments: true })
  }
  return run(platform === 'darwin' ? 'open' : 'xdg-open', [path.resolve(file)])
}
