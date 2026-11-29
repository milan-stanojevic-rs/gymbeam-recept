import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { NextResponse } from 'next/server'
import { config } from '@/config'
import { ensureMigrated } from '@/db'
import { createRun, listRuns } from '@/db/repo'
import { enqueue } from '@/queue'
import { Brief } from '@/schemas'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const lines = (v: FormDataEntryValue | null) =>
  String(v ?? '')
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean)

export async function GET() {
  await ensureMigrated()
  return NextResponse.json(await listRuns())
}

async function saveUpload(file: File, dir: string, name: string) {
  const ext = path.extname(file.name).toLowerCase() || '.png'
  if (!['.png', '.jpg', '.jpeg', '.webp', '.svg'].includes(ext)) throw new Error(`Nepodržan format datoteke: ${file.name}`)
  const dest = path.join(dir, `${name}${ext}`)
  await fs.writeFile(dest, Buffer.from(await file.arrayBuffer()))
  return path.relative(config.root, dest)
}

export async function POST(req: Request) {
  await ensureMigrated()
  const form = await req.formData()
  const uploadDir = path.join(config.root, 'inputs', 'uploads', crypto.randomUUID())
  await fs.mkdir(uploadDir, { recursive: true })

  try {
    const example = form.get('useExampleAssets') === 'on'
    const exampleBrief = example ? JSON.parse(await fs.readFile(path.join(config.root, 'briefs/gymbeam-hr.json'), 'utf8')) : null

    const logoFile = form.get('logo')
    const shots = form.getAll('screenshots').filter((f): f is File => f instanceof File && f.size > 0)
    const logo = logoFile instanceof File && logoFile.size > 0 ? await saveUpload(logoFile, uploadDir, 'logo') : exampleBrief?.assets.logo
    const screenshots = shots.length
      ? await Promise.all(shots.map((f, i) => saveUpload(f, uploadDir, `instagram-${String(i + 1).padStart(2, '0')}`)))
      : (exampleBrief?.assets.instagramScreenshots ?? [])

    const parsed = Brief.safeParse({
      brand: String(form.get('brand') ?? '').trim(),
      instagram: String(form.get('instagram') ?? '').trim(),
      website: String(form.get('website') ?? '').trim(),
      market: String(form.get('market') ?? 'Hrvatska').trim() || 'Hrvatska',
      products: lines(form.get('products')).map((url) => ({ url })),
      audience: String(form.get('audience') ?? '').trim(),
      tone: String(form.get('tone') ?? '').trim() || undefined,
      creativeDirection: String(form.get('creativeDirection') ?? '').trim() || undefined,
      goals: lines(form.get('goals')),
      inspiration: lines(form.get('inspiration')),
      constraints: lines(form.get('constraints')),
      assets: { logo, instagramScreenshots: screenshots, references: [] },
    })
    if (!parsed.success) return NextResponse.json({ error: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('\n') }, { status: 400 })

    const brief = parsed.data
    const id = await createRun({
      name: `${brief.brand} — ${new Date().toLocaleString('hr-HR')}`,
      brief,
      autoChain: true,
      autoApprove: form.get('autoApprove') === 'on',
    })
    await enqueue(id, 'brief')
    return NextResponse.json({ id })
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 })
  }
}
