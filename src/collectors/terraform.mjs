// Terraform structure, IAM breadth, and Lambda inventory (code shipped with infra).
import { countLines, matcher } from '../lib/repo.mjs'

const tfFiles = repo => repo.files.filter(f => /^[^/]+\.tf$/.test(f) || /^modules\/.+\.tf$/.test(f))
const lineOf = (text, index) => text.slice(0, index).split('\n').length

export const tfStructure = {
  id: 'tf-structure',
  run({ repo }) {
    const files = tfFiles(repo)
    let lines = 0, resources = 0, variables = 0, validations = 0, modules = 0, preventDestroy = 0, archives = 0
    for (const f of files) {
      const t = repo.read(f)
      lines += countLines(t)
      resources += (t.match(/^resource\s+"/gm) ?? []).length
      variables += (t.match(/^variable\s+"/gm) ?? []).length
      validations += (t.match(/^\s*validation\s*\{/gm) ?? []).length
      modules += (t.match(/^module\s+"/gm) ?? []).length
      preventDestroy += (t.match(/prevent_destroy\s*=\s*true/g) ?? []).length
      archives += (t.match(/^data\s+"archive_file"/gm) ?? []).length
    }
    const tfvars = repo.files.filter(f => /\.tfvars(\.json)?$/.test(f))
    return {
      metrics: {
        tfFiles: files.length,
        tfLines: lines,
        resources,
        variables,
        variableValidations: validations,
        modules,
        preventDestroy,
        lambdaZipsBuiltByTerraform: archives,
        trackedTfvars: tfvars.length,
        lockfile: repo.exists('.terraform.lock.hcl') ? 1 : 0
      },
      evidence: tfvars.map(f => ({ file: f, note: 'tfvars file tracked in git' }))
    }
  }
}

/** Broad IAM grants. Counts statements, not intent: each hit is listed so a person can confirm it. */
export const tfIam = {
  id: 'tf-iam',
  run({ repo }) {
    const patterns = {
      adminPolicy: /AdministratorAccess/g,
      actionWildcard: /Action\s*=\s*"\*"|Action\s*=\s*\[\s*"\*"\s*\]/g,
      resourceWildcard: /Resource\s*=\s*"\*"/g,
      principalWildcard: /Principal\s*=\s*"\*"/g
    }
    const counts = Object.fromEntries(Object.keys(patterns).map(k => [k, 0]))
    const evidence = []
    const sources = [...tfFiles(repo), ...repo.files.filter(f => /^README\.md$/.test(f))]
    for (const f of sources) {
      const t = repo.read(f)
      for (const [name, re] of Object.entries(patterns)) {
        for (const m of t.matchAll(re)) {
          counts[name]++
          if (evidence.length < 25) evidence.push({ file: f, line: lineOf(t, m.index), note: `${name}: ${m[0]}` })
        }
      }
    }
    return {
      metrics: {
        ...counts,
        iamRoles: tfFiles(repo).reduce((s, f) => s + (repo.read(f).match(/^resource\s+"aws_iam_role"/gm) ?? []).length, 0)
      },
      evidence
    }
  }
}

/**
 * Lambda sources next to the infra, and whether they have tests.
 * options: dir (default "lambda"), testGlobs.
 */
export const lambdaInventory = {
  id: 'lambda-inventory',
  run({ repo }, { dir = 'lambda', testGlobs = ['**/*.test.*', '**/*.spec.*', '**/test/**'] }) {
    const isTest = matcher(testGlobs)
    const prefix = dir + '/'
    const inDir = repo.files.filter(f => f.startsWith(prefix))
    const names = [...new Set(inDir.map(f => f.slice(prefix.length).split('/')[0]))]
    const rows = names.map(name => {
      const mine = inDir.filter(f => f.startsWith(`${prefix}${name}/`))
      const code = mine.filter(f => /\.(m?js|ts)$/.test(f) && !isTest(f))
      return {
        name,
        lines: code.reduce((s, f) => s + countLines(repo.read(f)), 0),
        tests: mine.some(isTest),
        packageJson: mine.some(f => f.endsWith('/package.json'))
      }
    })
    const lines = rows.reduce((s, r) => s + r.lines, 0)
    const tested = rows.filter(r => r.tests)
    return {
      metrics: {
        lambdas: rows.length,
        lambdaLines: lines,
        lambdasWithTests: tested.length,
        lambdasWithoutTests: rows.length - tested.length,
        largestLambdaLines: rows.reduce((m, r) => Math.max(m, r.lines), 0)
      },
      evidence: rows.map(r => ({ file: `${dir}/${r.name}/`, note: `${r.lines} lines, ${r.tests ? 'has tests' : 'no tests'}` }))
    }
  }
}
