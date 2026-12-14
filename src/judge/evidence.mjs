// Builds the bounded, scrubbed evidence a judge may see. The model never browses the repo:
// it sees only these excerpts and the measured facts.
import { matcher } from '../lib/repo.mjs'

// Files that are never sent, even when a profile glob matches them.
const NEVER_SEND = [
  /(^|\/)\.env(\.|$)/, /\.tfvars(\.json)?$/, /\.(pem|key|p12|pfx|jks)$/, /(^|\/)id_(rsa|ed25519|ecdsa)/,
  /(^|\/)\.npmrc$/, /(^|\/)\.netrc$/, /\.tfstate/, /(^|\/)credentials(\.|$)/i, /(^|\/)secrets?[./]/i
]

const SECRET_PATTERNS = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g, '[REDACTED PRIVATE KEY]'],
  [/\bAKIA[0-9A-Z]{16}\b/g, '[REDACTED AWS KEY ID]'],
  [/\bsk-ant-[A-Za-z0-9_-]{10,}/g, '[REDACTED API KEY]'],
  [/\bsb_secret_[A-Za-z0-9_-]{10,}/g, '[REDACTED API KEY]'],
  [/\bgh[pousr]_[A-Za-z0-9]{30,}/g, '[REDACTED GITHUB TOKEN]'],
  [/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g, '[REDACTED JWT]'],
  [/((?:password|passwd|secret|token|api[_-]?key)\s*[:=]\s*)(['"])[^'"\n]{8,}\2/gi, '$1$2[REDACTED]$2']
]

export const isSendable = file => !NEVER_SEND.some(re => re.test(file))

export function scrub(text) {
  return SECRET_PATTERNS.reduce((t, [re, to]) => t.replace(re, to), text)
}

/** First lines of a text that fit in maxChars, cut at a line boundary. */
function head(text, maxChars) {
  if (text.length <= maxChars) return { text, truncated: false }
  const cut = text.slice(0, maxChars)
  return { text: cut.slice(0, cut.lastIndexOf('\n') + 1 || maxChars), truncated: true }
}

/**
 * spec: { sources: [{ scope: "app" | "root" | "infra", globs, exclude?, maxFiles?, maxChars?, order?: "path" | "largest" }], totalChars? }
 * Returns { items: [{ id, scope, file, startLine, endLine, truncated, text }], omitted: [files not sent] }.
 */
export function buildBundle(spec, { repo, rootRepo, infraRepo = null }) {
  const totalLimit = spec.totalChars ?? 60000
  const items = []
  const omitted = []
  const seen = new Set()
  let used = 0
  for (const src of spec.sources) {
    // An "infra" source is read from the infrastructure repository, and skipped when none was given.
    const source = src.scope === 'root' ? rootRepo : src.scope === 'infra' ? infraRepo : repo
    if (!source) continue
    const keep = matcher(src.globs, src.exclude ?? [])
    let files = source.files.filter(keep)
    for (const f of files.filter(f => !isSendable(f))) omitted.push(`${f} (never sent)`)
    files = files.filter(isSendable)
    const size = f => source.read(f).length
    files.sort(src.order === 'largest' ? (a, b) => size(b) - size(a) || a.localeCompare(b) : (a, b) => a.localeCompare(b))
    for (const file of files.slice(0, src.maxFiles ?? 5)) {
      const key = `${src.scope ?? 'app'}:${file}`
      if (seen.has(key)) continue
      seen.add(key)
      const { text, truncated } = head(scrub(source.read(file)), src.maxChars ?? 6000)
      if (used + text.length > totalLimit) { omitted.push(`${file} (over the total size budget)`); continue }
      used += text.length
      const lines = text.split('\n').length - (text.endsWith('\n') ? 1 : 0)
      items.push({ id: `E${items.length + 1}`, scope: src.scope ?? 'app', file, startLine: 1, endLine: lines, truncated, text })
    }
  }
  return { items, omitted, chars: used }
}

/** Excerpt with the original line numbers, for the model to read. */
export function numbered(item) {
  const lines = item.text.replace(/\n$/, '').split('\n')
  return lines.map((l, i) => `${String(item.startLine + i).padStart(4)}| ${l}`).join('\n')
}
