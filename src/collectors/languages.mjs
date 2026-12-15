// What languages the tracked files are written in. Used to tell when a profile does not fit a repository:
// a profile for JavaScript cannot grade a C# project, and must say so instead of grading nothing as "A".
const FAMILIES = {
  js: ['js', 'mjs', 'cjs', 'jsx', 'ts', 'tsx', 'mts', 'cts'],
  python: ['py'],
  csharp: ['cs'],
  go: ['go'],
  java: ['java'],
  kotlin: ['kt', 'kts'],
  ruby: ['rb'],
  php: ['php'],
  rust: ['rs'],
  swift: ['swift'],
  cpp: ['c', 'h', 'cc', 'cpp', 'hpp'],
  terraform: ['tf']
}

/** Names shown to people, for the "this repository is mostly ..." sentence. */
export const LANGUAGE_NAMES = {
  js: 'JavaScript or TypeScript', python: 'Python', csharp: 'C#', go: 'Go', java: 'Java', kotlin: 'Kotlin', ruby: 'Ruby',
  php: 'PHP', rust: 'Rust', swift: 'Swift', cpp: 'C or C++', terraform: 'Terraform'
}

const FAMILY_OF = Object.fromEntries(Object.entries(FAMILIES).flatMap(([family, exts]) => exts.map(e => [e, family])))

/**
 * Counts tracked code files by language family, and the share that is JavaScript or TypeScript.
 * Metrics: total, one per family, jsShare (0 to 1; 0 when there are no code files).
 * @type {{ id: string, run: (ctx: { repo: any }) => { metrics: Record<string, number> } }}
 */
export const languages = {
  id: 'languages',
  run({ repo }) {
    /** @type {Record<string, number>} */
    const counts = Object.fromEntries(Object.keys(FAMILIES).map(f => [f, 0]))
    for (const file of repo.files) {
      const ext = file.includes('.') ? file.slice(file.lastIndexOf('.') + 1).toLowerCase() : ''
      const family = FAMILY_OF[ext]
      if (family) counts[family]++
    }
    const total = Object.values(counts).reduce((a, b) => a + b, 0)
    return { metrics: { total, ...counts, jsShare: total ? Math.round((counts.js / total) * 100) / 100 : 0 } }
  }
}
