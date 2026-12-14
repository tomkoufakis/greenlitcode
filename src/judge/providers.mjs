// A provider turns one request into one parsed answer: async ({ system, user, schema, area, attempt }) => ({ answer, meta }).
// Judging code only knows this shape, so tests and offline replays use the same path as live calls.

/** Replays recorded answers: { "<area id>": [answer, answer, ...] }, used in order. For tests and the prompt-pack workflow. */
export function answersProvider(recorded) {
  const used = {}
  return async ({ area }) => {
    const list = recorded[area.id]
    if (!list?.length) throw new Error(`no recorded answers for "${area.id}"`)
    const i = (used[area.id] ?? 0)
    used[area.id] = i + 1
    return { answer: list[Math.min(i, list.length - 1)], meta: { model: 'recorded', usage: null } }
  }
}

/**
 * Calls Claude through the official SDK. The SDK is loaded only here, so everything else runs without it installed.
 * Credentials come from the environment (`ant auth login` or ANTHROPIC_API_KEY); nothing is read or stored here.
 * Opus 5.5 always thinks and rejects sampling parameters, so determinism comes from repeated runs, not temperature.
 * Server-side fallbacks are on so a safety-classifier decline on security-themed code is retried on a fallback model.
 */
/** @param {{ model?: string, effort?: 'low' | 'medium' | 'high' | 'xhigh' | 'max', maxTokens?: number }} [options] */
export async function anthropicProvider({ model = 'claude-opus-5-5', effort = 'high', maxTokens = 16000 } = {}) {
  const { default: Anthropic } = await import('@anthropic-ai/sdk')
  const client = new Anthropic()
  return async ({ system, user, schema }) => {
    let res
    try {
      res = await client.beta.messages.create({
        model,
        max_tokens: maxTokens,
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        system,
        output_config: { effort, format: { type: 'json_schema', schema } },
        messages: [{ role: 'user', content: user }]
      })
    } catch (e) {
      if (e instanceof Anthropic.APIError) throw new Error(`Anthropic API error ${e.status}: ${e.message}`, { cause: e })
      throw e
    }
    if (res.stop_reason === 'refusal') throw new Error(`the model declined (${res.stop_details?.category ?? 'unknown category'})`)
    if (res.stop_reason === 'max_tokens') throw new Error('the answer was cut off at max_tokens')
    const text = res.content.filter(b => b.type === 'text').map(b => b.text).join('')
    let answer
    try { answer = JSON.parse(text) } catch { throw new Error('the answer was not valid JSON') }
    return { answer, meta: { model: res.model, usage: res.usage ?? null } }
  }
}
