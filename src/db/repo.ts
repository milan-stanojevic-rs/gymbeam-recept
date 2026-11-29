import { q } from './index'
import { config } from '../config'
import { costOf, type CallUsage } from '../lib/costs'
import type { PhaseId, PhaseStatus } from '../pipeline/phase-ids'

export interface RunRow {
  id: string
  name: string
  brief: unknown
  auto_chain: boolean
  auto_approve: boolean
  created_at: string
}

export interface PhaseRow {
  run_id: string
  phase: PhaseId
  status: PhaseStatus
  output: unknown
  error: string | null
  feedback: string | null
  logs: { t: string; msg: string }[]
  started_at: string | null
  finished_at: string | null
}

export async function createRun(input: { name: string; brief: unknown; autoChain: boolean; autoApprove: boolean }) {
  const [row] = await q<{ id: string }>(
    'INSERT INTO runs (name, brief, auto_chain, auto_approve) VALUES ($1, $2, $3, $4) RETURNING id',
    [input.name, JSON.stringify(input.brief), input.autoChain, input.autoApprove],
  )
  return row.id
}

export async function getRun(id: string) {
  const [row] = await q<RunRow>('SELECT * FROM runs WHERE id = $1', [id])
  if (!row) throw new Error(`Izvođenje ${id} ne postoji`)
  return row
}

export async function listRuns() {
  return q<RunRow & { total_cost: string; done_phases: number; busy: boolean; queued: boolean }>(
    `SELECT r.*, COALESCE((SELECT SUM(cost_usd) FROM ai_calls c WHERE c.run_id = r.id), 0) AS total_cost,
            (SELECT COUNT(*) FROM phase_results p WHERE p.run_id = r.id AND p.status = 'done')::int AS done_phases,
            EXISTS (SELECT 1 FROM jobs j WHERE j.run_id = r.id AND j.status = 'running' AND j.locked_at > now() - interval '15 minutes') AS busy,
            EXISTS (SELECT 1 FROM jobs j WHERE j.run_id = r.id AND j.status = 'queued') AS queued
     FROM runs r ORDER BY created_at DESC LIMIT 50`,
  )
}

export async function getPhases(runId: string) {
  return q<PhaseRow>('SELECT * FROM phase_results WHERE run_id = $1', [runId])
}

export async function getPhase(runId: string, phase: PhaseId) {
  const [row] = await q<PhaseRow>('SELECT * FROM phase_results WHERE run_id = $1 AND phase = $2', [runId, phase])
  return row ?? null
}

export async function setPhase(
  runId: string,
  phase: PhaseId,
  patch: Partial<{ status: PhaseStatus; output: unknown; error: string | null; feedback: string | null; started: boolean; finished: boolean; clearLogs: boolean }>,
) {
  await q(
    `INSERT INTO phase_results (run_id, phase, status, output, error, feedback, started_at, finished_at)
     VALUES ($1, $2, COALESCE($3, 'pending'), $4, $5, $6, CASE WHEN $7 THEN now() END, CASE WHEN $8 THEN now() END)
     ON CONFLICT (run_id, phase) DO UPDATE SET
       status = COALESCE($3, phase_results.status),
       output = CASE WHEN $9 THEN $4 ELSE phase_results.output END,
       error = CASE WHEN $10 THEN $5 ELSE phase_results.error END,
       feedback = CASE WHEN $11 THEN $6 ELSE phase_results.feedback END,
       started_at = CASE WHEN $7 THEN now() ELSE phase_results.started_at END,
       finished_at = CASE WHEN $8 THEN now() WHEN $7 THEN NULL ELSE phase_results.finished_at END,
       logs = CASE WHEN $12 THEN '[]'::jsonb ELSE phase_results.logs END,
       updated_at = now()`,
    [
      runId,
      phase,
      patch.status ?? null,
      patch.output === undefined ? null : JSON.stringify(patch.output),
      patch.error ?? null,
      patch.feedback ?? null,
      !!patch.started,
      !!patch.finished,
      patch.output !== undefined,
      patch.error !== undefined,
      patch.feedback !== undefined,
      !!patch.clearLogs,
    ],
  )
}

export async function appendLog(runId: string, phase: PhaseId, msg: string) {
  await q(
    `UPDATE phase_results SET logs = logs || jsonb_build_array(jsonb_build_object('t', now(), 'msg', $3::text)), updated_at = now()
     WHERE run_id = $1 AND phase = $2`,
    [runId, phase, msg],
  )
}

export async function recordCall(
  scope: { runId?: string; phase?: PhaseId },
  call: CallUsage & { model: string; latencyMs: number; ok: boolean; cached?: boolean },
) {
  const cost = call.ok && !call.cached ? costOf(call, config.prices) : 0
  await q(
    `INSERT INTO ai_calls (run_id, phase, provider, model, kind, input_tokens, output_tokens, units, cost_usd, latency_ms, cached, ok)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
    [
      scope.runId ?? null,
      scope.phase ?? null,
      call.provider,
      call.model,
      call.kind,
      call.inputTokens ?? 0,
      call.outputTokens ?? 0,
      call.units ?? 0,
      cost,
      call.latencyMs,
      !!call.cached,
      call.ok,
    ],
  )
  return cost
}

export async function spent(runId: string) {
  const [row] = await q<{ s: string | null }>('SELECT SUM(cost_usd) AS s FROM ai_calls WHERE run_id = $1', [runId])
  return Number(row?.s ?? 0)
}

export async function costSummary(runId: string) {
  return q<{ phase: string; provider: string; kind: string; calls: number; cached: number; cost: string; latency_ms: number }>(
    `SELECT phase, provider, kind, COUNT(*)::int AS calls, SUM(CASE WHEN cached THEN 1 ELSE 0 END)::int AS cached,
            SUM(cost_usd) AS cost, SUM(latency_ms)::int AS latency_ms
     FROM ai_calls WHERE run_id = $1 GROUP BY phase, provider, kind ORDER BY phase`,
    [runId],
  )
}

export async function allCalls(runId: string) {
  return q('SELECT * FROM ai_calls WHERE run_id = $1 ORDER BY id', [runId])
}

export async function addPostFeedback(runId: string, postId: string, verdict: 'approved' | 'rejected', comment?: string) {
  await q('INSERT INTO post_feedback (run_id, post_id, verdict, comment) VALUES ($1, $2, $3, $4)', [runId, postId, verdict, comment ?? null])
}

export async function getPostFeedback(runId: string) {
  return q<{ post_id: string; verdict: string; comment: string | null; created_at: string }>(
    'SELECT post_id, verdict, comment, created_at FROM post_feedback WHERE run_id = $1 ORDER BY id',
    [runId],
  )
}

export async function recentRejections(brand: string, limit = 10) {
  return q<{ post_id: string; comment: string }>(
    `SELECT f.post_id, f.comment FROM post_feedback f JOIN runs r ON r.id = f.run_id
     WHERE f.verdict = 'rejected' AND f.comment IS NOT NULL AND r.brief->>'brand' = $1
     ORDER BY f.id DESC LIMIT $2`,
    [brand, limit],
  )
}

export async function deleteRun(runId: string) {
  const busy = await q("SELECT 1 FROM jobs WHERE run_id = $1 AND status = 'running' AND locked_at > now() - interval '15 minutes'", [runId])
  if (busy.length) return false
  await q('DELETE FROM runs WHERE id = $1', [runId])
  return true
}
