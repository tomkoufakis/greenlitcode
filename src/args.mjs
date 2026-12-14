// Command-line parsing: `cmd --flag value ... --switch positional`.
const SWITCHES = new Set(['runChecks', 'send', 'open'])

const camel = name => name.replace(/-([a-z])/g, (_, c) => c.toUpperCase())

export function parseArgs(argv) {
  const [cmd, ...rest] = argv
  const flags = {}
  const positional = []
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i]
    if (!a.startsWith('--')) { positional.push(a); continue }
    const name = camel(a.slice(2))
    if (SWITCHES.has(name)) { flags[name] = true; continue }
    const value = rest[i + 1]
    if (value === undefined || value.startsWith('--')) throw new Error(`${a} needs a value`)
    flags[name] = value
    i++
  }
  return { cmd, flags, positional }
}
