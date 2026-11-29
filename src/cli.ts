import path from 'node:path'
import fs from 'node:fs/promises'
import { parseArgs } from 'node:util'
import { migrate, pool } from './db'
import { costSummary, createRun, getPhases, getRun, setPhase } from './db/repo'
import { Brief } from './schemas'
import { PHASE_ORDER, isPhaseId, type PhaseId } from './pipeline/phase-ids'
import { executePhase, phaseReady, PHASES } from './pipeline/runner'
import { runDir } from './storage'

const { values } = parseArgs({
  options: {
    brief: { type: 'string', short: 'b' },
    run: { type: 'string', short: 'r' },
    from: { type: 'string' },
    to: { type: 'string' },
    'auto-approve': { type: 'boolean', default: false },
    feedback: { type: 'string' },
    help: { type: 'boolean', short: 'h' },
  },
})

if (values.help || (!values.brief && !values.run)) {
  console.log(`Upotreba:
  npm run recipe -- --brief briefs/gymbeam-hr.json [--auto-approve]
  npm run recipe -- --run <id> [--from plan] [--to qa] [--feedback "komentar"] [--auto-approve]

  --brief         novo izvođenje iz JSON brifa
  --run           nastavi postojeće izvođenje (preskače završene faze)
  --from          ponovno pokreni od ove faze (i sve iza nje)
  --to            stani nakon ove faze
  --feedback      komentar za fazu --from (npr. dorada plana)
  --auto-approve  ne čekaj ručno odobrenje plana`)
  process.exit(0)
}

await migrate()

let runId = values.run
if (!runId) {
  const brief = Brief.parse(JSON.parse(await fs.readFile(values.brief!, 'utf8')))
  runId = await createRun({ name: `${brief.brand} — ${new Date().toLocaleString('hr-HR')}`, brief, autoChain: false, autoApprove: values['auto-approve'] })
  console.log(`Novo izvođenje: ${runId}`)
}

const run = await getRun(runId)
const from = values.from && isPhaseId(values.from) ? values.from : undefined
const to = values.to && isPhaseId(values.to) ? values.to : 'export'

if (from) {
  for (const id of PHASE_ORDER.slice(0, PHASE_ORDER.indexOf(from))) {
    const file = runDir(runId, 'faze', `${String(PHASE_ORDER.indexOf(id)).padStart(2, '0')}-${id}.json`)
    const saved = await fs.readFile(file, 'utf8').catch(() => null)
    if (saved) await setPhase(runId, id, { output: JSON.parse(saved) })
  }
  for (const id of PHASE_ORDER.slice(PHASE_ORDER.indexOf(from))) await setPhase(runId, id, { status: 'pending' })
  if (values.feedback) await setPhase(runId, from, { feedback: values.feedback })
}

for (const id of PHASE_ORDER.slice(0, PHASE_ORDER.indexOf(to) + 1) as PhaseId[]) {
  const status = (await getPhases(runId)).find((p) => p.phase === id)?.status
  if (status === 'done') {
    console.log(`✓ ${id} (već završeno)`)
    continue
  }
  if (status === 'awaiting_approval') {
    if (values['auto-approve'] || run.auto_approve) await setPhase(runId, id, { status: 'done' })
    else {
      console.log(`⏸  ${id} čeka odobrenje. Pregledaj ${path.relative(process.cwd(), runDir(runId, 'faze'))} pa pokreni s --auto-approve ili odobri u aplikaciji.`)
      break
    }
    continue
  }
  if (!(await phaseReady(runId, id))) break
  console.log(`▶ ${PHASES[id].id}: ${PHASES[id].summary}`)
  try {
    await executePhase(runId, id)
  } catch (e) {
    console.error(`✗ ${id}: ${(e as Error).message}`)
    console.error(`Nastavi kasnije: npm run recipe -- --run ${runId}`)
    break
  }
  const after = (await getPhases(runId)).find((p) => p.phase === id)?.status
  if (after === 'awaiting_approval' && (values['auto-approve'] || run.auto_approve)) await setPhase(runId, id, { status: 'done' })
  else if (after === 'awaiting_approval') {
    console.log(`⏸  ${id} čeka odobrenje. Pregledaj ${path.relative(process.cwd(), runDir(runId, 'faze'))} pa nastavi s: npm run recipe -- --run ${runId} --auto-approve`)
    break
  }
}

const costs = await costSummary(runId)
console.log(`\nTrošak do sada: ${costs.reduce((s, r) => s + Number(r.cost), 0).toFixed(2)} USD`)
console.log(`Rezultati: ${path.relative(process.cwd(), runDir(runId))}`)
await pool.end()
