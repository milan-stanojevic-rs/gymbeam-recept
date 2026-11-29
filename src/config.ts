import path from 'node:path'

try {
  process.loadEnvFile(path.resolve(process.cwd(), '.env.local'))
} catch {}

const num = (v: string | undefined, d: number) => (v && !Number.isNaN(Number(v)) ? Number(v) : d)
const env = process.env

export const config = {
  root: process.cwd(),
  databaseUrl: env.DATABASE_URL ?? 'postgres://recept:recept@localhost:5433/recept',
  dataDir: path.resolve(env.DATA_DIR ?? 'data'),
  promptsDir: path.resolve('prompts'),
  anthropic: {
    apiKey: env.ANTHROPIC_API_KEY,
    model: env.ANTHROPIC_MODEL || 'claude-sonnet-5-5',
    reviewModel: env.ANTHROPIC_REVIEW_MODEL || env.ANTHROPIC_MODEL || 'claude-sonnet-5-5',
  },
  google: {
    apiKey: env.GOOGLE_API_KEY,
    imageModel: env.GEMINI_IMAGE_MODEL || 'gemini-3.1-flash-image',
    videoModel: env.VEO_MODEL || 'veo-3.1-fast-generate-preview',
  },
  fal: {
    apiKey: env.FAL_KEY,
    imageModel: env.FAL_IMAGE_MODEL || 'fal-ai/nano-banana-2',
    videoModel: env.FAL_VIDEO_MODEL || 'fal-ai/veo3.1/fast',
  },
  media: {
    provider: (env.MEDIA_PROVIDER || (env.FAL_KEY ? 'fal' : 'google')) as 'fal' | 'google',
  },
  reel: {
    maxScenes: num(env.REEL_MAX_SCENES, 2),
    resolution: env.REEL_RESOLUTION || '720p',
    mode: (env.VIDEO_MODE || 'auto') as 'auto' | 'veo' | 'stills',
    clipSeconds: 8,
    endcardSeconds: 3,
  },
  qa: { reviewers: Math.max(1, Math.min(3, num(env.QA_REVIEWERS, 2))) },
  budgetUsd: num(env.RUN_BUDGET_USD, 15),
  prices: {
    anthropicInputPerMTok: num(env.PRICE_ANTHROPIC_INPUT_PER_MTOK, 3),
    anthropicOutputPerMTok: num(env.PRICE_ANTHROPIC_OUTPUT_PER_MTOK, 15),
    image: num(env.PRICE_IMAGE, 0.12),
    videoPerSecond: num(env.PRICE_VIDEO_PER_SECOND, 0.15),
  },
  workerConcurrency: num(env.WORKER_CONCURRENCY, 1),
}

export type Prices = typeof config.prices
