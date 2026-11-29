import { q } from './db'
import { setPhase } from './db/repo'
import type { PhaseId } from './pipeline/phase-ids'

export interface Job {
  id: string
  run_id: string
  phase: PhaseId
  attempts: number
  max_attempts: number
}

export async function enqueue(runId: string, phase: PhaseId) {
  const existing = await q('SELECT 1 FROM jobs WHERE run_id = $1 AND phase = $2 AND status IN ($3, $4)', [runId, phase, 'queued', 'running'])
  if (existing.length) return
  await q('INSERT INTO jobs (run_id, phase) VALUES ($1, $2)', [runId, phase])
  await setPhase(runId, phase, { status: 'queued', error: null })
}

export async function claimJob(): Promise<Job | null> {
  const [job] = await q<Job>(
    `UPDATE jobs SET status = 'running', locked_at = now(), attempts = attempts + 1
     WHERE id = (
       SELECT id FROM jobs WHERE status = 'queued' AND run_after <= now()
       ORDER BY id FOR UPDATE SKIP LOCKED LIMIT 1
     )
     RETURNING id, run_id, phase, attempts, max_attempts`,
  )
  return job ?? null
}

export async function completeJob(id: string) {
  await q(`UPDATE jobs SET status = 'done', locked_at = NULL WHERE id = $1`, [id])
}

export async function failJob(job: Job, error: string, retryable: boolean) {
  const retry = retryable && job.attempts < job.max_attempts
  await q(
    `UPDATE jobs SET status = $2, last_error = $3, locked_at = NULL,
       run_after = now() + make_interval(secs => $4::int)
     WHERE id = $1`,
    [job.id, retry ? 'queued' : 'failed', error, 30 * job.attempts],
  )
  return retry
}

export async function recoverStaleJobs(minutes = 20) {
  const rows = await q(
    `UPDATE jobs SET status = 'queued', locked_at = NULL
     WHERE status = 'running' AND locked_at < now() - make_interval(mins => $1::int) RETURNING id`,
    [minutes],
  )
  return rows.length
}
