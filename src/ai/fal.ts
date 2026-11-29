import { config } from '../config'

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

function headers() {
  if (!config.fal.apiKey) throw new Error('FAL_KEY nije postavljen u .env.local')
  return { Authorization: `Key ${config.fal.apiKey}`, 'Content-Type': 'application/json' }
}

async function json<T>(res: Response): Promise<T> {
  const text = await res.text()
  if (!res.ok) throw new Error(`fal.ai HTTP ${res.status}: ${text.slice(0, 500)}`)
  return JSON.parse(text) as T
}

export async function falRun<T>(model: string, input: Record<string, unknown>, opts: { timeoutMs?: number; onWait?: (s: number) => void | Promise<void> } = {}): Promise<T> {
  const submit = await json<{ request_id: string; status_url: string; response_url: string }>(
    await fetch(`https://queue.fal.run/${model}`, { method: 'POST', headers: headers(), body: JSON.stringify(input) }),
  )
  const t0 = Date.now()
  const deadline = t0 + (opts.timeoutMs ?? 10 * 60_000)
  for (;;) {
    const status = await json<{ status: string; error?: unknown }>(await fetch(submit.status_url, { headers: headers() }))
    if (status.status === 'COMPLETED') break
    if (status.error) throw new Error(`fal.ai: ${JSON.stringify(status.error)}`)
    if (Date.now() > deadline) throw new Error(`fal.ai: zahtjev traje predugo (${model})`)
    await sleep(3000)
    await opts.onWait?.(Math.round((Date.now() - t0) / 1000))
  }
  return json<T>(await fetch(submit.response_url, { headers: headers() }))
}

export async function download(url: string) {
  const res = await fetch(url, { signal: AbortSignal.timeout(120_000) })
  if (!res.ok) throw new Error(`Preuzimanje nije uspjelo: HTTP ${res.status}`)
  return Buffer.from(await res.arrayBuffer())
}

export const dataUri = (buf: Buffer, mime: string) => `data:${mime};base64,${buf.toString('base64')}`
