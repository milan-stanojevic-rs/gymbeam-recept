import fs from 'node:fs/promises'
import path from 'node:path'
import { GoogleGenAI, Modality } from '@google/genai'
import sharp from 'sharp'
import { config } from '../config'
import { recordCall, spent } from '../db/repo'
import { sha } from '../lib/text'
import { ensureDir, exists } from '../storage'
import { dataUri, download, falRun } from './fal'
import { BudgetExceededError, type CallScope } from './scope'

let client: GoogleGenAI | null = null

function getClient() {
  if (!config.google.apiKey) throw new Error('GOOGLE_API_KEY nije postavljen u .env.local')
  return (client ??= new GoogleGenAI({ apiKey: config.google.apiKey }))
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

async function guardBudget(scope: CallScope, expected: number) {
  if (!scope.runId) return
  const limit = scope.budgetUsd ?? config.budgetUsd
  const s = await spent(scope.runId)
  if (s + expected > limit) throw new BudgetExceededError(`Poziv bi prešao budžet izvođenja (${s.toFixed(2)} + ~${expected.toFixed(2)} > ${limit} USD).`)
}

const cachePath = (kind: string, key: string, ext: string) => path.join(config.dataDir, 'cache', kind, `${key}.${ext}`)

export interface ImageRef {
  data: Buffer
  mimeType: string
}

type Aspect = '1:1' | '4:5' | '9:16' | '3:4'

export async function generateImage(
  scope: CallScope,
  opts: { prompt: string; aspectRatio: Aspect; references?: ImageRef[]; outPath: string; variant?: number },
): Promise<{ path: string; cached: boolean }> {
  const useFal = config.media.provider === 'fal'
  const provider = useFal ? 'fal' : 'google'
  const model = useFal ? (opts.references?.length ? `${config.fal.imageModel}/edit` : config.fal.imageModel) : config.google.imageModel
  const key = sha([model, opts.prompt, opts.aspectRatio, String(opts.variant ?? 0), ...(opts.references ?? []).map((r) => sha(r.data))].join('|'))
  const cached = cachePath('images', key, 'png')
  await ensureDir(path.dirname(opts.outPath))
  if (await exists(cached)) {
    await fs.copyFile(cached, opts.outPath)
    await recordCall(scope, { provider, kind: 'image', model, units: 1, latencyMs: 0, ok: true, cached: true })
    return { path: opts.outPath, cached: true }
  }
  await guardBudget(scope, config.prices.image)
  const t0 = Date.now()
  try {
    const buf = useFal ? await falImage(model, opts) : await googleImage(model, opts)
    await ensureDir(path.dirname(cached))
    await fs.writeFile(cached, buf)
    await fs.writeFile(opts.outPath, buf)
    await recordCall(scope, { provider, kind: 'image', model, units: 1, latencyMs: Date.now() - t0, ok: true })
    return { path: opts.outPath, cached: false }
  } catch (e) {
    await recordCall(scope, { provider, kind: 'image', model, latencyMs: Date.now() - t0, ok: false })
    throw e
  }
}

async function googleImage(model: string, opts: { prompt: string; aspectRatio: Aspect; references?: ImageRef[] }) {
  const res = await getClient().models.generateContent({
    model,
    contents: [
      {
        role: 'user',
        parts: [...(opts.references ?? []).map((r) => ({ inlineData: { mimeType: r.mimeType, data: r.data.toString('base64') } })), { text: opts.prompt }],
      },
    ],
    config: { responseModalities: [Modality.IMAGE], imageConfig: { aspectRatio: opts.aspectRatio } },
  })
  const part = res.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data)
  if (!part?.inlineData?.data) {
    const reason = res.candidates?.[0]?.finishReason ?? res.promptFeedback?.blockReason ?? 'nepoznato'
    throw new Error(`Model nije vratio sliku (razlog: ${reason}). ${res.text ?? ''}`.trim())
  }
  return Buffer.from(part.inlineData.data, 'base64')
}

async function falImage(model: string, opts: { prompt: string; aspectRatio: Aspect; references?: ImageRef[] }) {
  const refs = await Promise.all(
    (opts.references ?? []).map(async (r) =>
      dataUri(
        await sharp(r.data).flatten({ background: '#ffffff' }).resize({ width: 1400, height: 1400, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 92 }).toBuffer(),
        'image/jpeg',
      ),
    ),
  )
  const out = await falRun<{ images?: { url: string }[] }>(model, {
    prompt: opts.prompt,
    aspect_ratio: opts.aspectRatio,
    num_images: 1,
    output_format: 'png',
    resolution: '2K',
    ...(refs.length ? { image_urls: refs } : {}),
  })
  const url = out.images?.[0]?.url
  if (!url) throw new Error(`fal.ai nije vratio sliku: ${JSON.stringify(out).slice(0, 300)}`)
  return url.startsWith('data:') ? Buffer.from(url.split(',')[1], 'base64') : download(url)
}

export async function generateVideo(
  scope: CallScope,
  opts: { prompt: string; negativePrompt?: string; outPath: string; aspectRatio?: '9:16' | '16:9' },
): Promise<{ path: string; cached: boolean }> {
  const useFal = config.media.provider === 'fal'
  const provider = useFal ? 'fal' : 'google'
  const model = useFal ? config.fal.videoModel : config.google.videoModel
  const seconds = config.reel.clipSeconds
  const key = sha([model, opts.prompt, opts.negativePrompt ?? '', opts.aspectRatio ?? '9:16', config.reel.resolution, String(seconds)].join('|'))
  const cached = cachePath('videos', key, 'mp4')
  await ensureDir(path.dirname(opts.outPath))
  if (await exists(cached)) {
    await fs.copyFile(cached, opts.outPath)
    await recordCall(scope, { provider, kind: 'video', model, units: seconds, latencyMs: 0, ok: true, cached: true })
    return { path: opts.outPath, cached: true }
  }
  await guardBudget(scope, seconds * config.prices.videoPerSecond)
  const t0 = Date.now()
  try {
    await ensureDir(path.dirname(cached))
    if (useFal) await falVideo(scope, model, seconds, opts, cached)
    else await googleVideo(scope, model, seconds, opts, cached, t0)
    await fs.copyFile(cached, opts.outPath)
    await recordCall(scope, { provider, kind: 'video', model, units: seconds, latencyMs: Date.now() - t0, ok: true })
    return { path: opts.outPath, cached: false }
  } catch (e) {
    await recordCall(scope, { provider, kind: 'video', model, latencyMs: Date.now() - t0, ok: false })
    throw e
  }
}

async function falVideo(scope: CallScope, model: string, seconds: number, opts: { prompt: string; negativePrompt?: string; aspectRatio?: string }, dest: string) {
  let lastLog = 0
  const out = await falRun<{ video?: { url: string } }>(
    model,
    {
      prompt: opts.prompt,
      aspect_ratio: opts.aspectRatio ?? '9:16',
      duration: `${seconds}s`,
      resolution: config.reel.resolution,
      generate_audio: true,
      negative_prompt: opts.negativePrompt,
    },
    {
      timeoutMs: 12 * 60_000,
      onWait: async (s) => {
        if (s - lastLog >= 15) {
          lastLog = s
          await scope.log?.(`Čekam video… ${s} s`)
        }
      },
    },
  )
  if (!out.video?.url) throw new Error(`fal.ai nije vratio video: ${JSON.stringify(out).slice(0, 300)}`)
  await fs.writeFile(dest, await download(out.video.url))
}

async function googleVideo(scope: CallScope, model: string, seconds: number, opts: { prompt: string; negativePrompt?: string; aspectRatio?: string }, dest: string, t0: number) {
  const ai = getClient()
  let op = await ai.models.generateVideos({
    model,
    prompt: opts.prompt,
    config: {
      aspectRatio: opts.aspectRatio ?? '9:16',
      resolution: config.reel.resolution,
      durationSeconds: seconds,
      numberOfVideos: 1,
      negativePrompt: opts.negativePrompt,
    },
  })
  const deadline = Date.now() + 12 * 60_000
  while (!op.done) {
    if (Date.now() > deadline) throw new Error('Generiranje videa traje predugo (>12 min)')
    await sleep(10_000)
    await scope.log?.(`Čekam video… ${Math.round((Date.now() - t0) / 1000)} s`)
    op = await ai.operations.getVideosOperation({ operation: op })
  }
  const video = op.response?.generatedVideos?.[0]?.video
  if (!video) {
    const why = op.error ? JSON.stringify(op.error) : JSON.stringify(op.response?.raiMediaFilteredReasons ?? 'nepoznato')
    throw new Error(`Video nije generiran: ${why}`)
  }
  if (video.videoBytes) await fs.writeFile(dest, Buffer.from(video.videoBytes, 'base64'))
  else {
    await ai.files.download({ file: video, downloadPath: dest })
    await waitForStableFile(dest)
  }
}

async function waitForStableFile(file: string) {
  let last = -1
  for (let i = 0; i < 60; i++) {
    const size = (await fs.stat(file).catch(() => null))?.size ?? 0
    if (size > 0 && size === last) return
    last = size
    await sleep(500)
  }
  throw new Error('Preuzimanje videa nije završeno')
}
