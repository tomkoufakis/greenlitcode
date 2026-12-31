// Redacts secrets from text before a judge may see it. What counts as a secret is listed in config/redaction.json; this
// file only finds the value that belongs to a name. A secret that nothing marks as one can be missed. When in doubt it
// redacts, and it keeps the lines of every named value, because findings cite line numbers.
import { readFileSync } from 'node:fs'

const config = JSON.parse(readFileSync(new URL('../../config/redaction.json', import.meta.url), 'utf8'))
const anyOf = list => `(?:${list.join('|')})`

const TOKEN_FORMATS = Object.entries(config.tokenFormats).map(([name, re]) => [new RegExp(String(re), 'g'), `[REDACTED ${name}]`])
const NAME = anyOf(config.secretNames.map(n => n.replace(/^_/, '[_-]').replace(/(?<=\w)_/g, '[_-]?'))) + `(?:[_-]${anyOf(config.nameSuffixes)})?`
const REFERENCE = anyOf([...config.safeReferences, '\\[REDACTED[ A-Z]*\\]'])
const WORD = anyOf([...config.safeWords, '~', '[|>][-+\\d]*']) // the last one starts a YAML block, see redactBlocks
const SAFE = new RegExp(`^(?:${REFERENCE}|${WORD})$`, 'i')

// { name: DB_PASSWORD, value: ... } on one line or two, as in Kubernetes and ECS settings.
const PAIR = `\\bname["']?\\s*[:=]\\s*["']?[\\w.-]{0,80}?${NAME}["']?\\s*,?\\s*["']?value["']?\\s*[:=]\\s*`
const OPERATOR = '(?::=|=>|={1,3}|:)(?![=>])'

// name = "value", with an optional type (`token: string = "..."`), or name 'value' as in SQL.
const QUOTED = new RegExp(`(${PAIR}|${NAME}(?:["'\`]?(?:\\s*:\\s*\\w+(?=\\s*=))?\\s*${OPERATOR}\\s*|[ \\t]+(?=')))(["'\`])((?:\\\\.|(?!\\2)[^\\\\\\r\\n])+)\\2`, 'gi')

// Without quotes, the rest of the line goes, unless it starts with a safe value. A safe word must be the whole value.
const REST = `(?!["'\`]?(?:${REFERENCE}["'\`]?(?=[\\s,;)}\\]]|$)|${WORD}["'\`]?[ \\t]*(?:[#,;)}\\]]|$)))\\S[^\\r\\n]*`
const PLAIN = new RegExp(`(${PAIR}|${NAME}["'\`]?[ \\t]*${OPERATOR}[ \\t]*)${REST}`, 'gim')
// A space can separate them too (`--token x`, `ENV DB_PASSWORD x`), but only after a compound name that is not a variable.
const AFTER_SPACE = new RegExp(`((?<!\\$\\{?\\w{0,40})(?:(?<=[_-])|(?=[_-]))${NAME}[ \\t]+)(?![-|&<>;=:!{})\\]\\\\])${REST}`, 'gim')
const BLOCK_START = new RegExp(`^([ \\t]*(?:- +)*)["']?[\\w.-]{0,80}?${NAME}["']?[ \\t]*:[ \\t]*([|>][-+\\d]*)?[ \\t]*(?:#.*)?\\r?$`, 'i')

const URL_PASSWORD = /(:\/\/[^\s:/@'"`]{0,100}:)([^\s@/'"`]+)(?=@)/g
const AUTH_HEADER = /\b((?:Bearer|Basic)\s+)(?=[A-Za-z._~+/=-]*\d)([\w.~+/=-]{8,})/gi

const CODE_FILE = /\.(?:[mc]?[jt]sx?|vue|svelte|html?|tf|json|sql)$/i
const NODE_SCRIPT = /^#![^\n]*\b(?:node|bun|deno)\b/
const DOCUMENT = /\.(?:md|txt)$/i

const redact = value => SAFE.test(value.trim()) ? value : '[REDACTED]'

/** YAML values on the lines below their name: after `password: |`, `password: >-` or `password:` alone. */
function redactBlocks(text) {
  const lines = text.split('\n')
  for (let i = 0; i < lines.length; i++) {
    const start = BLOCK_START.exec(lines[i])
    if (!start) continue
    const inside = l => l.trim() === '' || l.search(/\S/) > start[1].length
    // Without a marker, a line such as `secretName: app` or `- item` is nested settings, not the value.
    if (!start[2] && /^\s*(?:- |[^\s].*:(?:\s|$))/.test(lines[i + 1] ?? '')) continue
    while (i + 1 < lines.length && inside(lines[i + 1])) { i++; lines[i] = lines[i].replace(/\S[^\r]*/, redact) }
  }
  return lines.join('\n')
}

/**
 * `file` decides how values without quotes are read. In code, `token = getToken()` is an expression and stays; in
 * settings, scripts and documents (and when no file is given), an unquoted value is the value itself.
 */
export function scrub(text, file = '') {
  const isCode = CODE_FILE.test(file) || NODE_SCRIPT.test(text)
  const out = TOKEN_FORMATS.reduce((t, [re, to]) => t.replace(re, to), text)
    .replace(URL_PASSWORD, (_, before, value) => before + redact(value))
    .replace(AUTH_HEADER, (_, before, value) => before + redact(value))
    // Short quoted strings in code are mostly labels and field types (`password: 'text'`).
    .replace(QUOTED, (all, before, quote, value) => isCode && value.length < 8 ? all : before + quote + redact(value) + quote)
  if (isCode) return out
  const plain = redactBlocks(out).replace(PLAIN, '$1[REDACTED]')
  return DOCUMENT.test(file) ? plain : plain.replace(AFTER_SPACE, '$1[REDACTED]') // in a sentence, a space means nothing
}
