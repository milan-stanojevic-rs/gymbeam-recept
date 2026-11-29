import { execFile } from 'node:child_process'
import fs from 'node:fs/promises'
import path from 'node:path'
import { promisify } from 'node:util'
import { config } from '../../config'
import { allCalls, costSummary, getPostFeedback } from '../../db/repo'
import type { BrandAnalysis, ContentPlan } from '../../schemas'
import { ensureDir, writeJson } from '../../storage'
import { PHASE_ORDER } from '../phase-ids'
import { analysisMarkdown, planMarkdown, postsMarkdown, qaMarkdown } from '../report'
import type { BriefOutput } from './brief'
import type { ProduceOutput } from './produce'
import type { QaOutput } from './qa'
import type { PhaseDef } from '../types'

const run = promisify(execFile)
const FOLDER: Record<string, string> = { carousel: 'karusel', single: 'slika', reel: 'reel' }
const FORMAT_HR: Record<string, string> = { carousel: 'karusel', single: 'slika', reel: 'reel' }

export const exportPhase: PhaseDef = {
  id: 'export',
  deps: ['qa'],
  summary: 'Slaže paket za predaju: objave s opisima, analizu, plan, QA izvještaj, troškove, izvore, promptove i međurezultate faza.',
  async run(ctx) {
    const briefOut = await ctx.output<BriefOutput>('brief')
    const analysis = await ctx.output<BrandAnalysis>('research')
    const plan = await ctx.output<ContentPlan>('plan')
    const produced = await ctx.output<ProduceOutput>('produce')
    const qa = await ctx.output<QaOutput>('qa')

    const out = ctx.dir('export')
    await fs.rm(out, { recursive: true, force: true })
    await ensureDir(out)

    for (const [i, post] of produced.posts.entries()) {
      const dir = path.join(out, `objava-${i + 1}-${FOLDER[post.format]}`)
      await ensureDir(dir)
      for (const f of post.files) await fs.copyFile(ctx.dir(f), path.join(dir, path.basename(f)))
      await fs.writeFile(path.join(dir, 'opis.txt'), `${post.caption}\n\n${post.hashtags.join(' ')}\n`)
      await fs.writeFile(path.join(dir, 'alt-tekst.txt'), `${post.altText}\n`)
    }

    const feedback = await getPostFeedback(ctx.runId)
    await fs.writeFile(path.join(out, 'OBJAVE.md'), postsMarkdown(plan, produced, qa, feedback))
    await fs.writeFile(path.join(out, 'analiza-brenda.md'), analysisMarkdown(analysis))
    await fs.writeFile(path.join(out, 'plan-sadrzaja.md'), planMarkdown(plan, analysis))
    await fs.writeFile(path.join(out, 'provjera-kvalitete.md'), qaMarkdown(qa))

    const calls = await allCalls(ctx.runId)
    const header = 'faza,pruzatelj,model,vrsta,ulazni_tokeni,izlazni_tokeni,jedinice,trosak_usd,latencija_ms,iz_kesa,uspjeh'
    const rows = calls.map((c) =>
      [c.phase, c.provider, c.model, c.kind, c.input_tokens, c.output_tokens, c.units, c.cost_usd, c.latency_ms, c.cached, c.ok].join(','),
    )
    await fs.writeFile(path.join(out, 'troskovi.csv'), [header, ...rows].join('\n'))
    const summary = await costSummary(ctx.runId)
    const total = summary.reduce((s, r) => s + Number(r.cost), 0)
    const PHASE: Record<string, string> = { brief: 'Brif i ulazi', research: 'Analiza brenda', plan: 'Plan sadržaja', produce: 'Izrada objava', qa: 'Provjera kvalitete', export: 'Isporuka' }
    const SERVICE: Record<string, string> = { anthropic: 'Claude', fal: 'fal.ai', google: 'Google' }
    const KIND: Record<string, string> = { text: 'tekst', image: 'slike', video: 'video' }
    const dur = (ms: number) => {
      const t = Math.round(ms / 1000)
      return t < 60 ? `${t} s` : `${Math.floor(t / 60)} min ${t % 60} s`
    }
    const rowsMd = summary
      .filter((r) => Number(r.cost) > 0 || r.cached > 0)
      .sort((a, b) => PHASE_ORDER.indexOf(a.phase as never) - PHASE_ORDER.indexOf(b.phase as never))
      .map((r) => `| ${PHASE[r.phase] ?? r.phase} | ${SERVICE[r.provider] ?? r.provider} · ${KIND[r.kind] ?? r.kind} | ${r.calls} | ${r.cached} | ${Number(r.cost).toLocaleString('hr-HR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} $ | ${dur(r.latency_ms)} |`)
    const secs = summary.reduce((s, r) => s + r.latency_ms, 0) / 1000
    await fs.writeFile(
      path.join(out, 'troskovi.md'),
      `# Vrijeme i trošak\n\n**Ukupni trošak AI poziva:** ${total.toLocaleString('hr-HR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} $ · **rad modela:** ${Math.floor(secs / 60)} min ${Math.round(secs % 60)} s\n\nIznosi uključuju sve iteracije ove demonstracije. Ponovljeni pozivi s istim zahtjevom uzimaju se iz predmemorije i ne naplaćuju se.\n\n| Faza | Usluga | Pozivi | Iz predmemorije | Trošak | Vrijeme |\n|---|---|---|---|---|---|\n${rowsMd.join('\n')}\n\nCijene su procjene prema cjeniku u \`.env\` (\`PRICE_*\`), ne račun pružatelja. Svi pojedinačni pozivi nalaze se u \`troskovi.csv\`.\n`,
    )

    await fs.cp(ctx.dir('sources'), path.join(out, 'izvori'), { recursive: true })
    await fs.cp(ctx.dir('assets'), path.join(out, 'ulazi'), { recursive: true })
    const used = new Set(analysis.products.flatMap((p) => (p.packshot ? [path.basename(p.packshot)] : [])))
    const prodDir = path.join(out, 'ulazi', 'products')
    for (const f of await fs.readdir(prodDir).catch(() => [] as string[])) if (!used.has(f)) await fs.rm(path.join(prodDir, f), { force: true })
    await fs.cp(config.promptsDir, path.join(out, 'promptovi'), { recursive: true })
    await writeJson(path.join(out, 'faze', '00-brief.json'), briefOut)
    for (const [i, id] of PHASE_ORDER.entries()) {
      if (id === 'export' || id === 'brief') continue
      await writeJson(path.join(out, 'faze', `${String(i).padStart(2, '0')}-${id}.json`), await ctx.output(id))
    }
    await writeJson(path.join(out, 'faze', 'povratne-informacije.json'), feedback)
    await fs.writeFile(
      path.join(out, 'PROCITAJ-ME.md'),
      `# ${ctx.brief.brand} — paket objava\n\nPaket je izradio recept „Od Instagram brenda do tri gotove objave”.\n\n| Što | Gdje |\n|---|---|\n| Pregled triju objava: format, cilj, obrazloženje, opis, alt tekst, ocjene i odluka urednika | \`OBJAVE.md\` |\n${produced.posts.map((p, i) => `| Objava ${i + 1} (${FORMAT_HR[p.format]}): medijske datoteke, \`opis.txt\`, \`alt-tekst.txt\` | \`objava-${i + 1}-${FOLDER[p.format]}/\` |`).join('\n')}\n| Analiza brenda s provjerenim činjenicama i izvorima | \`analiza-brenda.md\` |\n| Plan sadržaja s obrazloženjem i promptovima | \`plan-sadrzaja.md\` |\n| Provjera kvalitete | \`provjera-kvalitete.md\` |\n| Vrijeme i trošak | \`troskovi.md\`, \`troskovi.csv\` |\n| Ulazne reference (logo, snimke profila, fotografije proizvoda) | \`ulazi/\` |\n| Spremljeni tekstovi izvora | \`izvori/\` |\n| Promptovi korišteni u receptu (na engleskom jer su upute modelima; sav sadržaj objava je na hrvatskom) | \`promptovi/\` |\n| Međurezultati svih faza (JSON) i odluke urednika | \`faze/\` |\n\nZa ponovno pokretanje recepta vidi README u repozitoriju.\n`,
    )

    const zip = ctx.dir(`${ctx.brief.brand.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-paket.zip`)
    await fs.rm(zip, { force: true })
    try {
      await run('zip', ['-rq', zip, '.'], { cwd: out })
    } catch (e) {
      await ctx.log(`ZIP nije napravljen (${(e as Error).message}); mapa export/ je potpuna.`)
    }
    await ctx.log(`Paket spreman: ${path.relative(config.root, out)}`)
    return { dir: path.relative(ctx.dir(), out), zip: path.relative(ctx.dir(), zip), totalCostUsd: Math.round(total * 100) / 100 }
  },
}
