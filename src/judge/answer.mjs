// The answer a judge must give, and the checks that decide whether to believe it.
import { SCALE } from '../lib/grading.mjs'

export const MIN_FINDINGS = 2
export const MAX_QUOTE = 200

/** JSON schema for structured output; the evidence ids are enumerated per request. */
export function answerSchema(evidenceIds) {
  return {
    type: 'object',
    additionalProperties: false,
    required: ['grade', 'confidence', 'rationale', 'findings', 'actions', 'missing_evidence'],
    properties: {
      grade: { type: 'string', enum: SCALE },
      confidence: { type: 'string', enum: ['low', 'medium', 'high'] },
      rationale: { type: 'string' },
      findings: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['claim', 'evidence_id', 'quote'],
          properties: {
            claim: { type: 'string' },
            evidence_id: { type: 'string', enum: evidenceIds },
            quote: { type: 'string' }
          }
        }
      },
      actions: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['action', 'effort'],
          properties: { action: { type: 'string' }, effort: { type: 'string', enum: ['Small', 'Medium', 'Large'] } }
        }
      },
      missing_evidence: { type: 'array', items: { type: 'string' } }
    }
  }
}

const squash = s => s.replace(/\s+/g, ' ').trim()

/** Numbers with two or more digits, or a decimal point, as plain strings ("12,572" -> "12572"). Single digits are ordinary words. */
export const numbersIn = text => new Set((String(text).match(/\d[\d,]*(?:\.\d+)?/g) ?? []).map(n => n.replace(/,/g, '')).filter(n => n.length >= 2 || n.includes('.')))

/**
 * Checks a parsed answer against the evidence it was given. Nothing here trusts the model:
 * a finding counts only if its quote really appears in the excerpt it cites.
 * Returns { problems: [string], findings: [{ claim, file, line, quote }] } where findings are the verified ones.
 */
export function verifyAnswer(answer, items, { facts = null } = {}) {
  const problems = []
  if (!answer || typeof answer !== 'object') return { problems: ['the answer is not an object'], findings: [] }
  if (!SCALE.includes(answer.grade)) problems.push(`grade "${answer.grade}" is not one of ${SCALE.join(', ')}`)
  if (!['low', 'medium', 'high'].includes(answer.confidence)) problems.push('confidence must be low, medium or high')
  if (typeof answer.rationale !== 'string' || !answer.rationale.trim()) problems.push('rationale is empty')
  if (!Array.isArray(answer.missing_evidence)) problems.push('missing_evidence must be a list')
  if (!Array.isArray(answer.findings)) return { problems: [...problems, 'findings must be a list'], findings: [] }

  if (answer.actions !== undefined) {
    if (!Array.isArray(answer.actions)) problems.push('actions must be a list')
    else answer.actions.forEach((x, n) => {
      if (typeof x?.action !== 'string' || !x.action.trim()) problems.push(`action ${n + 1} is empty`)
      if (!['Small', 'Medium', 'Large'].includes(x?.effort)) problems.push(`action ${n + 1}: effort must be Small, Medium or Large`)
    })
  }

  const byId = new Map(items.map(i => [i.id, i]))
  const verified = []
  answer.findings.forEach((f, n) => {
    const item = byId.get(f?.evidence_id)
    if (!item) return problems.push(`finding ${n + 1}: unknown evidence id "${f?.evidence_id}"`)
    if (typeof f.quote !== 'string' || !f.quote.trim()) return problems.push(`finding ${n + 1}: no quote`)
    if (f.quote.length > MAX_QUOTE) return problems.push(`finding ${n + 1}: quote is longer than ${MAX_QUOTE} characters`)
    const exact = item.text.indexOf(f.quote)
    if (exact === -1 && !squash(item.text).includes(squash(f.quote))) {
      return problems.push(`finding ${n + 1}: the quote does not appear in ${item.id} (${item.file}): "${f.quote.slice(0, 60)}"`)
    }
    const line = exact === -1 ? item.startLine : item.startLine + item.text.slice(0, exact).split('\n').length - 1
    verified.push({ claim: f.claim, file: item.file, line, quote: f.quote })
  })
  // Numbers must come from the measured facts or the evidence, not from the model's memory or arithmetic.
  if (facts) {
    const known = new Set([...Object.values(facts).flatMap(v => [...numbersIn(v)]), ...items.flatMap(i => [...numbersIn(i.text)])])
    const prose = [answer.rationale, ...(answer.findings ?? []).map(f => f?.claim), ...(answer.actions ?? []).map(x => x?.action)].join(' ')
    for (const n of numbersIn(prose)) if (!known.has(n)) problems.push(`the number ${n} in the answer is not in the measured facts or the evidence`)
  }
  if (verified.length < MIN_FINDINGS) problems.push(`only ${verified.length} finding(s) have a quote that appears in the evidence; at least ${MIN_FINDINGS} are required`)
  return { problems, findings: verified }
}
