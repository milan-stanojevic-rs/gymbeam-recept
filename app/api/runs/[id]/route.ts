import fs from 'node:fs/promises'
import { NextResponse } from 'next/server'
import { runDir } from '@/storage'
import { ensureMigrated } from '@/db'
import { costSummary, deleteRun, getPhases, getPostFeedback, getRun } from '@/db/repo'
import { PHASE_ORDER, PHASE_TITLES } from '@/pipeline/phase-ids'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  await ensureMigrated()
  const { id } = await params
  try {
    const [run, phases, costs, feedback] = await Promise.all([getRun(id), getPhases(id), costSummary(id), getPostFeedback(id)])
    const ordered = PHASE_ORDER.map((p) => phases.find((x) => x.phase === p) ?? { phase: p, status: 'pending', output: null, logs: [], error: null, feedback: null })
    return NextResponse.json({
      run,
      phases: ordered.map((p) => ({ ...p, title: PHASE_TITLES[p.phase] })),
      costs,
      totalCost: costs.reduce((s, c) => s + Number(c.cost), 0),
      feedback,
    })
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 404 })
  }
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  await ensureMigrated()
  const { id } = await params
  if (!/^[0-9a-f-]{36}$/.test(id)) return NextResponse.json({ error: 'Neispravan identifikator.' }, { status: 400 })
  if (!(await deleteRun(id))) return NextResponse.json({ error: 'Izvođenje je u tijeku. Pričekaj da završi pa ga obriši.' }, { status: 409 })
  await fs.rm(runDir(id), { recursive: true, force: true })
  return NextResponse.json({ ok: true })
}
