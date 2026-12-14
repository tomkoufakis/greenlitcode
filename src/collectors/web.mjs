// Web server configuration: which servers send which security headers.
import { matcher } from '../lib/repo.mjs'

/** Text of each `server { ... }` block, found by matching braces. Comments are skipped, so a commented header does not count. */
export function serverBlocks(conf) {
  const text = conf.replace(/#[^\n]*/g, '')
  const blocks = []
  const re = /\bserver\s*\{/g
  let m
  while ((m = re.exec(text))) {
    let depth = 1, i = m.index + m[0].length
    while (i < text.length && depth > 0) { depth += text[i] === '{' ? 1 : text[i] === '}' ? -1 : 0; i++ }
    blocks.push(text.slice(m.index, i))
    re.lastIndex = i
  }
  return blocks
}

/**
 * Per content-serving server (one with a `root`): does it send a content security policy and the HTTPS-only header?
 * Servers that only redirect or drop connections are not counted. Metrics: servers, serversWithCsp, serversWithHsts, cspShare, hstsShare.
 */
export const nginxHeaders = {
  id: 'nginx-headers',
  run({ repo }, { include = ['**/nginx.conf', '**/*.nginx'] } = {}) {
    const files = repo.files.filter(matcher(include))
    const rows = files.flatMap(file => serverBlocks(repo.read(file)).filter(b => /(?:^|[\s;{])root\s+[^;\s]+\s*;/.test(b)).map(b => ({
      file,
      name: b.match(/server_name\s+([^;]+);/)?.[1].trim() ?? 'unnamed',
      csp: /add_header\s+Content-Security-Policy\b/i.test(b),
      hsts: /add_header\s+Strict-Transport-Security\b/i.test(b)
    })))
    const n = rows.length, csp = rows.filter(r => r.csp).length, hsts = rows.filter(r => r.hsts).length
    return {
      metrics: { servers: n, serversWithCsp: csp, serversWithHsts: hsts, cspShare: n ? csp / n : 0, hstsShare: n ? hsts / n : 0 },
      evidence: rows.map(r => ({ file: r.file, note: `server ${r.name}: content security policy ${r.csp ? 'yes' : 'no'}, HTTPS-only header ${r.hsts ? 'yes' : 'no'}` }))
    }
  }
}
