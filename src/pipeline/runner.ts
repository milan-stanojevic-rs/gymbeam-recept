import { BudgetExceededError } from '../ai/scope'
import { appendLog, getPhase, getRun, setPhase } from '../db/repo'
import { enqueueNext, invalidateDownstream, phaseReady } from './control'
import { Brief } from '../schemas'
import { readJson, runDir, writeJson } from '../storage'
import { PHASE_ORDER, type PhaseId } from './phase-ids'
import { briefPhase } from './phases/brief'
import { exportPhase } from './phases/export'
import { planPhase } from './phases/plan'
import { producePhase } from './phases/produce'
import { qaPhase } from './phases/qa'
import { researchPhase } from './phases/research'
import type { PhaseContext, PhaseDef } from './types'

export const PHASES: Record<PhaseId, PhaseDef> = {
  brief: briefPhase,
  research: researchPhase,
  plan: planPhase,
  produce: producePhase,
  qa: qaPhase,
  export: exportPhase,
}

const outputFile = (runId: string, phase: PhaseId) => runDir(runId, 'faze', `${String(PHASE_ORDER.indexOf(phase)).padStart(2, '0')}-${phase}.json`)

export class NonRetryableError extends Error {}

export async function executePhase(runId: string, phase: PhaseId) {
  const run = await getRun(runId)
  const def = PHASES[phase]
  if (!(await phaseReady(runId, phase))) throw new NonRetryableError(`Faza ${phase} čeka da prethodne faze budu završene i odobrene`)
  const row = await getPhase(runId, phase)
  await setPhase(runId, phase, { status: 'running', error: null, started: true, clearLogs: true })
  await invalidateDownstream(runId, phase)

  const log = async (msg: string) => {
    console.log(`[${runId.slice(0, 8)}:${phase}] ${msg}`)
    await appendLog(runId, phase, msg)
  }
  const ctx: PhaseContext = {
    runId,
    run,
    brief: Brief.parse(run.brief),
    feedback: row?.feedback ?? null,
    dir: (...parts) => runDir(runId, ...parts),
    scope: { runId, phase, log },
    log,
    output: async <T>(id: PhaseId) => readJson<T>(outputFile(runId, id)),
  }

  try {
    const output = await def.run(ctx)
    await writeJson(outputFile(runId, phase), output)
    const status = def.needsApproval && !run.auto_approve ? 'awaiting_approval' : 'done'
    await setPhase(runId, phase, { status, output, finished: true })
    await log(status === 'awaiting_approval' ? 'Gotovo — čeka odobrenje.' : 'Gotovo.')
    if (status === 'done' && run.auto_chain) await enqueueNext(runId, phase)
    return output
  } catch (e) {
    const err = e as Error
    await setPhase(runId, phase, { status: 'failed', error: err.message, finished: true })
    await log(`Greška: ${err.message}`)
    if (err instanceof BudgetExceededError || err instanceof NonRetryableError || err.name === 'ZodError') throw new NonRetryableError(err.message)
    throw err
  }
}

export { phaseReady }
