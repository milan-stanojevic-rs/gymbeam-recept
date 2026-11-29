import { config } from './config'
import { migrate } from './db'
import { claimJob, completeJob, failJob, recoverStaleJobs } from './queue'
import { executePhase, NonRetryableError } from './pipeline/runner'

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
let stopping = false

async function loop(slot: number) {
  while (!stopping) {
    const job = await claimJob().catch((e) => {
      console.error('Red poslova nedostupan:', (e as Error).message)
      return null
    })
    if (!job) {
      await sleep(1500)
      continue
    }
    console.log(`[worker ${slot}] ${job.phase} za ${job.run_id.slice(0, 8)} (pokušaj ${job.attempts})`)
    try {
      await executePhase(job.run_id, job.phase)
      await completeJob(job.id)
    } catch (e) {
      const retry = await failJob(job, (e as Error).message, !(e instanceof NonRetryableError))
      console.error(`[worker ${slot}] ${job.phase} neuspjeh${retry ? ', ponovni pokušaj zakazan' : ''}: ${(e as Error).message}`)
    }
  }
}

await migrate()
const recovered = await recoverStaleJobs()
if (recovered) console.log(`Vraćeno u red ${recovered} prekinutih poslova.`)
console.log(`Worker pokrenut (paralelno: ${config.workerConcurrency}). Čekam poslove…`)
for (const sig of ['SIGINT', 'SIGTERM'] as const)
  process.on(sig, () => {
    stopping = true
    console.log('Zaustavljam nakon trenutnog posla…')
  })
await Promise.all(Array.from({ length: config.workerConcurrency }, (_, i) => loop(i + 1)))
process.exit(0)
