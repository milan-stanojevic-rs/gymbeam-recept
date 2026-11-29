import type { PhaseId } from '../pipeline/phase-ids'

export interface CallScope {
  runId?: string
  phase?: PhaseId
  log?: (msg: string) => void | Promise<void>
  budgetUsd?: number
}

export class BudgetExceededError extends Error {}
