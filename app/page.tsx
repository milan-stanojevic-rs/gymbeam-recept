import { ensureMigrated } from '@/db'
import { getPhases, listRuns } from '@/db/repo'
import NewRunForm from './new-run-form'
import Link from 'next/link'
import RunList from './run-list'

const FORMAT: Record<string, string> = { carousel: 'Karusel', single: 'Slika', reel: 'Reel' }
import { Icon } from './icons'

const FLOW = [
  ['brief', 'Brif', 'provjera ulaza i praznina'],
  ['research', 'Analiza', 'činjenice s izvorima'],
  ['plan', 'Plan', 'ti odobravaš'],
  ['produce', 'Izrada', 'karusel, slika i reel'],
  ['qa', 'Provjera', 'dva AI recenzenta'],
  ['export', 'Isporuka', 'paket spreman za objavu'],
]

export const dynamic = 'force-dynamic'

export default async function Home() {
  let runs: Awaited<ReturnType<typeof listRuns>> = []
  let dbError: string | null = null
  let showcase: { runId: string; brand: string; posts: { id: string; format: string; title: string; img?: string }[] } | null = null
  try {
    await ensureMigrated()
    runs = await listRuns()
    const best = runs.find((r) => r.done_phases === 6)
    if (best) {
      const produce = (await getPhases(best.id)).find((p) => p.phase === 'produce')?.output as { posts?: { id: string; format: string; title: string; files: string[]; cover?: string }[] } | undefined
      showcase = {
        runId: best.id,
        brand: (best.brief as { brand?: string }).brand ?? best.name,
        posts: (produce?.posts ?? []).map((p) => ({
          id: p.id,
          format: p.format,
          title: p.title,
          img: p.format === 'reel' ? (p.cover ?? p.files.find((f) => f.endsWith('.png'))) : p.files.find((f) => f.endsWith('.png')),
        })),
      }
    }
  } catch (e) {
    dbError = (e as Error).message
  }

  return (
    <>
      <header className="hero fade-up">
        <div className="eyebrow">AI recept za Instagram</div>
        <h1>
          Od Instagram brenda do <span className="hl">tri gotove objave</span>
        </h1>
        <p className="lead">Ispuni kratki brif. Recept analizira brend, predlaže plan koji odobravaš, izrađuje karusel, sliku i reel, provjerava ih i slaže paket za predaju.</p>
        <ol className="flow">
          {FLOW.map(([icon, title, text], i) => (
            <li key={icon} style={{ animationDelay: `${0.08 + i * 0.07}s` }}>
              <span className="flow-icon" style={{ animationDelay: `${1.2 + i * 1}s` }}>
                <Icon name={icon} />
              </span>
              <b>{title}</b>
              <span>{text}</span>
            </li>
          ))}
        </ol>
      </header>
      {showcase && showcase.posts.length > 0 && (
        <section className="showcase fade-up" style={{ animationDelay: '.2s' }}>
          <div className="showcase-wrap">
            <div className="showcase-text">
              <span className="eyebrow">Primjer rezultata</span>
              <h2>Tri gotove objave za {showcase.brand}</h2>
              <p className="muted">Karusel, reel i slika iz zadnjeg izvođenja. Otvori izvođenje i pogledaj kako su nastale: analiza s izvorima, plan, odluke, ocjene i trošak.</p>
              <Link href={`/runs/${showcase.runId}`} className="btn accent">
                Pogledaj kako su nastale <Icon name="arrow" size={16} />
              </Link>
            </div>
          <div className="showcase-grid">
            {showcase.posts.map((p, i) => (
              <Link key={p.id} href={`/runs/${showcase.runId}`} className="showcase-card">
                <span className="showcase-img">{p.img && <img src={`/api/files/runs/${showcase.runId}/${p.img}`} alt={p.title} loading="lazy" />}</span>
                <span className="showcase-meta">
                  <span className="chip">{FORMAT[p.format] ?? p.format}</span>
                  <span className="muted small">Objava {i + 1}</span>
                </span>
                <b>{p.title}</b>
              </Link>
            ))}
          </div>
          </div>
        </section>
      )}
      {dbError && (
        <div className="panel error">
          Baza nije dostupna: {dbError}
          <br />
          Pokreni <code>docker compose up -d</code> i osvježi stranicu.
        </div>
      )}
      <div className="home-grid">
        <NewRunForm />
        <RunList
          runs={runs.map((r) => ({
            id: r.id,
            brand: (r.brief as { brand?: string }).brand ?? r.name,
            createdAt: new Date(r.created_at).toISOString(),
            cost: Number(r.total_cost),
            done: r.done_phases,
            busy: r.busy,
            queued: r.queued,
          }))}
        />
      </div>
    </>
  )
}
