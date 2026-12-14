// CI configuration: how GitHub Actions are pinned, environments, approval gates.

const USES = /^\s*-?\s*uses:\s*([^\s#]+)/gm
const SHA = /@[0-9a-f]{40}$/

/** Counts `uses:` references by pin style. Local (./) actions are excluded: they are in the repo itself. */
export const workflowActions = {
  id: 'workflow-actions',
  run({ repo }) {
    const workflows = repo.files.filter(f => /^\.github\/workflows\/[^/]+\.ya?ml$/.test(f))
    let total = 0, sha = 0, tag = 0
    const envs = new Set()
    const evidence = []
    for (const file of workflows) {
      const text = repo.read(file)
      for (const m of text.matchAll(USES)) {
        const ref = m[1]
        if (ref.startsWith('./')) continue
        total++
        if (SHA.test(ref)) sha++
        else {
          tag++
          if (evidence.length < 25) evidence.push({ file, line: text.slice(0, m.index).split('\n').length, note: `pinned to a tag: ${ref}` })
        }
      }
      for (const m of text.matchAll(/^\s*environment:\s*([A-Za-z0-9_-]+)\s*$/gm)) envs.add(m[1])
    }
    return {
      metrics: {
        workflows: workflows.length,
        actionRefs: total,
        pinnedToSha: sha,
        pinnedToTag: tag,
        environments: envs.size
      },
      evidence: [...evidence, ...[...envs].map(e => ({ note: `deploys to GitHub environment "${e}"` }))]
    }
  }
}
