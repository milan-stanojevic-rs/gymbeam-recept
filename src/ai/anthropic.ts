import Anthropic from '@anthropic-ai/sdk'
import { z } from 'zod'
import { config } from '../config'
import { recordCall, spent } from '../db/repo'
import { BudgetExceededError, type CallScope } from './scope'

let client: Anthropic | null = null

function getClient() {
  if (!config.anthropic.apiKey) throw new Error('ANTHROPIC_API_KEY nije postavljen u .env.local')
  return (client ??= new Anthropic({ apiKey: config.anthropic.apiKey, maxRetries: 3 }))
}

export type Block = Anthropic.ContentBlockParam
export type ImageMime = 'image/png' | 'image/jpeg' | 'image/webp'

export const textBlock = (text: string): Block => ({ type: 'text', text })

export const imageBlock = (data: Buffer, mediaType: ImageMime = 'image/jpeg'): Block => ({
  type: 'image',
  source: { type: 'base64', media_type: mediaType, data: data.toString('base64') },
})

export function toolSchema(schema: z.ZodType): Anthropic.Tool.InputSchema {
  const js = z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' }) as Record<string, unknown>
  delete js.$schema
  return js as Anthropic.Tool.InputSchema
}

async function guardBudget(scope: CallScope) {
  if (!scope.runId) return
  const limit = scope.budgetUsd ?? config.budgetUsd
  const s = await spent(scope.runId)
  if (s >= limit) throw new BudgetExceededError(`Budžet izvođenja (${limit} USD) je potrošen (${s.toFixed(2)} USD).`)
}

async function call(scope: CallScope, params: Anthropic.MessageCreateParamsNonStreaming) {
  await guardBudget(scope)
  const t0 = Date.now()
  try {
    const res = await getClient().messages.create(params)
    const u = res.usage
    await recordCall(scope, {
      provider: 'anthropic',
      kind: 'text',
      model: params.model,
      inputTokens: u.input_tokens + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0),
      outputTokens: u.output_tokens,
      latencyMs: Date.now() - t0,
      ok: true,
    })
    return res
  } catch (e) {
    await recordCall(scope, { provider: 'anthropic', kind: 'text', model: params.model, latencyMs: Date.now() - t0, ok: false })
    throw e
  }
}

const mustCall = (name: string) =>
  `Rezultat uvijek predaj isključivo pozivom alata ${name}. Ne piši odgovor kao običan tekst.`

const systemBlocks = (system: string): Anthropic.TextBlockParam[] => [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }]

function issuesOf<T>(schema: z.ZodType<T>, input: unknown, validate?: (v: T) => string[]) {
  const parsed = schema.safeParse(input)
  if (!parsed.success) return { errors: parsed.error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`) }
  const errors = validate?.(parsed.data) ?? []
  return errors.length ? { errors } : { data: parsed.data }
}

export async function structured<T>(
  scope: CallScope,
  opts: {
    schema: z.ZodType<T>
    name: string
    description: string
    system: string
    content: Block[] | string
    model?: string
    maxTokens?: number
    validate?: (v: T) => string[]
    retries?: number
  },
): Promise<T> {
  const tool: Anthropic.Tool = { name: opts.name, description: opts.description, input_schema: toolSchema(opts.schema) }
  const messages: Anthropic.MessageParam[] = [{ role: 'user', content: opts.content }]
  const retries = opts.retries ?? 2
  for (let attempt = 0; attempt <= retries; attempt++) {
    const res = await call(scope, {
      model: opts.model ?? config.anthropic.model,
      max_tokens: opts.maxTokens ?? 8000,
      system: systemBlocks(`${opts.system}\n\n${mustCall(opts.name)}`),
      messages,
      tools: [tool],
      tool_choice: { type: 'auto' },
    })
    const block = res.content.find((b): b is Anthropic.ToolUseBlock => b.type === 'tool_use')
    if (!block) {
      await scope.log?.(`Model nije pozvao alat "${opts.name}" (pokušaj ${attempt + 1}), tražim ponovno.`)
      if (res.content.length) messages.push({ role: 'assistant', content: res.content })
      messages.push({ role: 'user', content: `Ne odgovaraj tekstom. Pozovi alat ${opts.name} s potpunim rezultatom.` })
      continue
    }
    const { data, errors } = issuesOf(opts.schema, block.input, opts.validate)
    if (data !== undefined) return data
    await scope.log?.(`Izlaz "${opts.name}" nije prošao validaciju (pokušaj ${attempt + 1}): ${errors!.slice(0, 4).join(' | ')}`)
    messages.push(
      { role: 'assistant', content: res.content },
      {
        role: 'user',
        content: [{ type: 'tool_result', tool_use_id: block.id, is_error: true, content: `Izlaz nije valjan. Ispravi i ponovno pozovi alat:\n- ${errors!.join('\n- ')}` }],
      },
    )
  }
  throw new Error(`"${opts.name}": strukturirani izlaz nije valjan ni nakon ${retries + 1} pokušaja`)
}

export interface AgentTool<I> {
  name: string
  description: string
  schema: z.ZodType<I>
  run: (input: I) => Promise<string>
}

export async function agent<T>(
  scope: CallScope,
  opts: {
    system: string
    content: Block[]
    tools: AgentTool<any>[]
    submit: { name: string; description: string; schema: z.ZodType<T>; validate?: (v: T) => string[] }
    maxSteps?: number
    model?: string
  },
): Promise<T> {
  const toolDefs: Anthropic.Tool[] = [
    ...opts.tools.map((t) => ({ name: t.name, description: t.description, input_schema: toolSchema(t.schema) })),
    { name: opts.submit.name, description: opts.submit.description, input_schema: toolSchema(opts.submit.schema) },
  ]
  const messages: Anthropic.MessageParam[] = [{ role: 'user', content: opts.content }]
  const maxSteps = opts.maxSteps ?? 12

  for (let step = 0; step < maxSteps + 3; step++) {
    const res = await call(scope, {
      model: opts.model ?? config.anthropic.model,
      max_tokens: 16000,
      system: systemBlocks(`${opts.system}\n\nKad završiš istraživanje, konačni rezultat predaj isključivo pozivom alata ${opts.submit.name}.`),
      messages,
      tools: toolDefs,
      tool_choice: { type: 'auto' },
    })
    messages.push({ role: 'assistant', content: res.content })
    const uses = res.content.filter((b): b is Anthropic.ToolUseBlock => b.type === 'tool_use')
    if (!uses.length) {
      messages.push({ role: 'user', content: `Kad završiš istraživanje, pozovi alat ${opts.submit.name} s konačnim rezultatom.` })
      continue
    }
    const results: Anthropic.ToolResultBlockParam[] = []
    for (const use of uses) {
      if (use.name === opts.submit.name) {
        const { data, errors } = issuesOf(opts.submit.schema, use.input, opts.submit.validate)
        if (data !== undefined) return data
        await scope.log?.(`Predani rezultat nije valjan: ${errors!.slice(0, 4).join(' | ')}`)
        results.push({ type: 'tool_result', tool_use_id: use.id, is_error: true, content: `Rezultat nije valjan:\n- ${errors!.join('\n- ')}` })
        continue
      }
      const tool = opts.tools.find((t) => t.name === use.name)
      try {
        if (!tool) throw new Error(`Nepoznat alat ${use.name}`)
        const out = await tool.run(tool.schema.parse(use.input))
        results.push({ type: 'tool_result', tool_use_id: use.id, content: out })
      } catch (e) {
        results.push({ type: 'tool_result', tool_use_id: use.id, is_error: true, content: (e as Error).message })
      }
    }
    const content: Anthropic.ContentBlockParam[] = [...results]
    if (step + 1 >= maxSteps - 1) content.push({ type: 'text', text: `Limit koraka je dosegnut. Odmah pozovi ${opts.submit.name} s analizom na temelju onoga što imaš.` })
    messages.push({ role: 'user', content })
  }
  throw new Error('Agent nije predao rezultat u dopuštenom broju koraka')
}
