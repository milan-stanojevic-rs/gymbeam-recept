import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { config } from './config'
import { migrate, pool } from './db'

const run = promisify(execFile)
const results: [string, boolean, string][] = []

async function check(name: string, fn: () => Promise<string>) {
  try {
    results.push([name, true, await fn()])
  } catch (e) {
    results.push([name, false, (e as Error).message.split('\n')[0]])
  }
}

await check('Node', async () => process.version)
await check('FFmpeg', async () => (await run('ffmpeg', ['-version'])).stdout.split('\n')[0])
await check('zip', async () => ((await run('zip', ['-v'])).stdout.split('\n')[1] ?? 'ok').trim())
await check('PostgreSQL', async () => {
  await migrate()
  return 'spojeno, shema ažurna'
})
await check('ANTHROPIC_API_KEY', async () => {
  if (!config.anthropic.apiKey) throw new Error('nije postavljen u .env.local')
  const res = await fetch('https://api.anthropic.com/v1/models', { headers: { 'x-api-key': config.anthropic.apiKey, 'anthropic-version': '2023-06-01' } })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return `valjan (model: ${config.anthropic.model})`
})
await check('Slike i video', async () => {
  if (config.media.provider === 'fal') {
    if (!config.fal.apiKey) throw new Error('MEDIA_PROVIDER=fal, ali FAL_KEY nije postavljen')
    const res = await fetch('https://queue.fal.run/fal-ai/fast-sdxl/requests/00000000-0000-0000-0000-000000000000/status', { headers: { Authorization: `Key ${config.fal.apiKey}` } })
    if (res.status === 401 || res.status === 403) throw new Error(`FAL_KEY odbijen (HTTP ${res.status})`)
    return `fal.ai (${config.fal.imageModel}, ${config.fal.videoModel}, video: ${config.reel.mode})`
  }
  return `Google (${config.google.imageModel}, video: ${config.reel.mode})`
})
if (config.media.provider === 'google') await check('GOOGLE_API_KEY', async () => {
  if (!config.google.apiKey) throw new Error('nije postavljen u .env.local')
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${config.google.apiKey}&pageSize=200`)
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const { models } = (await res.json()) as { models: { name: string }[] }
  const names = models.map((m) => m.name.replace('models/', ''))
  if (!names.includes(config.google.imageModel))
    throw new Error(`ključ radi, ali model slika ${config.google.imageModel} nije dostupan. Dostupni: ${names.filter((n) => /image/.test(n)).join(', ')}`)
  if (!names.includes(config.google.videoModel)) {
    const veo = names.filter((n) => /veo/.test(n))
    return `valjan (${config.google.imageModel}); ⚠️ video model ${config.google.videoModel} nedostupan${veo.length ? ` (dostupni: ${veo.join(', ')})` : ' (uključi billing za Veo)'} — reel koristi animirane fotografije`
  }
  return `valjan (${config.google.imageModel}, ${config.google.videoModel})`
})

for (const [name, ok, detail] of results) console.log(`${ok ? '✅' : '❌'} ${name.padEnd(18)} ${detail}`)
await pool.end()
process.exit(results.every((r) => r[1]) ? 0 : 1)
