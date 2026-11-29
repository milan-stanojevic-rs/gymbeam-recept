import type { CallScope } from '../ai/scope'
import type { RunRow } from '../db/repo'
import type { Brief } from '../schemas'
import type { PhaseId } from './phase-ids'

export interface PhaseContext {
  runId: string
  run: RunRow
  brief: Brief
  feedback: string | null
  dir: (...parts: string[]) => string
  scope: CallScope
  log: (msg: string) => Promise<void>
  output: <T>(phase: PhaseId) => Promise<T>
}

export interface PhaseDef {
  id: PhaseId
  deps: PhaseId[]
  needsApproval?: boolean
  summary: string
  run: (ctx: PhaseContext) => Promise<unknown>
}
