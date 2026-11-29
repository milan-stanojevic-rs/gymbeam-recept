import { appendLog, getPhase, getPhases, getRun, setPhase } from '../db/repo'
import { enqueue } from '../queue'
import { PHASE_DEPS, PHASE_ORDER, type PhaseId } from './phase-ids'

export async function phaseReady(runId: string, phase: PhaseId) {
  const phases = await getPhases(runId)
  return PHASE_DEPS[phase].every((d) => phases.find((p) => p.phase === d)?.status === 'done')
}

export function downstream(phase: PhaseId): PhaseId[] {
  const out: PhaseId[] = []
  for (const id of PHASE_ORDER) if (PHASE_DEPS[id].some((d) => d === phase || out.includes(d))) out.push(id)
  return out
}

export async function invalidateDownstream(runId: string, phase: PhaseId) {
  for (const id of downstream(phase)) {
    const row = await getPhase(runId, id)
    if (row && row.status !== 'pending') await setPhase(runId, id, { status: 'pending', error: null })
  }
}

export async function enqueueNext(runId: string, phase: PhaseId) {
  for (const id of PHASE_ORDER) if (PHASE_DEPS[id].includes(phase) && (await phaseReady(runId, id))) await enqueue(runId, id)
}

export async function approvePhase(runId: string, phase: PhaseId) {
  const row = await getPhase(runId, phase)
  if (row?.status !== 'awaiting_approval') throw new Error('Faza ne čeka odobrenje')
  await setPhase(runId, phase, { status: 'done' })
  await appendLog(runId, phase, 'Odobreno.')
  const run = await getRun(runId)
  if (run.auto_chain) await enqueueNext(runId, phase)
}

export async function requestPhase(runId: string, phase: PhaseId, feedback?: string) {
  if (feedback !== undefined) await setPhase(runId, phase, { feedback: feedback || null })
  if (!(await phaseReady(runId, phase))) throw new Error('Prethodne faze nisu završene i odobrene')
  await enqueue(runId, phase)
}
