import { NextResponse } from 'next/server'
import { ensureMigrated } from '@/db'
import { isPhaseId } from '@/pipeline/phase-ids'
import { approvePhase, requestPhase } from '@/pipeline/control'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function POST(req: Request, { params }: { params: Promise<{ id: string; phase: string }> }) {
  await ensureMigrated()
  const { id, phase } = await params
  if (!isPhaseId(phase)) return NextResponse.json({ error: 'Nepoznata faza' }, { status: 400 })
  const body = (await req.json().catch(() => ({}))) as { action?: 'run' | 'approve' | 'regenerate'; feedback?: string }
  try {
    if (body.action === 'approve') await approvePhase(id, phase)
    else await requestPhase(id, phase, body.action === 'regenerate' ? (body.feedback ?? '') : undefined)
    return NextResponse.json({ ok: true })
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 })
  }
}
