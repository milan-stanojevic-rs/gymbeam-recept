'use client'

import { use, useCallback, useEffect, useMemo, useState } from 'react'
import { Icon } from '../../icons'

/* eslint-disable @typescript-eslint/no-explicit-any */
type Phase = { phase: string; title: string; status: string; output: any; error: string | null; feedback: string | null; logs: { t: string; msg: string }[] }
type Detail = { run: { id: string; name: string; brief: any; auto_approve: boolean }; phases: Phase[]; costs: any[]; totalCost: number; feedback: any[] }
type Act = (phase: string, action: 'run' | 'approve' | 'regenerate', feedback?: string) => void

const STATUS: Record<string, string> = { pending: 'nije pokrenuto', queued: 'na čekanju', running: 'u tijeku', done: 'gotovo', awaiting_approval: 'čeka odobrenje', failed: 'greška' }
const FORMAT: Record<string, string> = { carousel: 'Karusel', single: 'Slika', reel: 'Reel' }
const SCORE: Record<string, string> = { brandConsistency: 'Dosljednost brendu', productFidelity: 'Vjernost proizvoda', legibility: 'Čitljivost', goalFit: 'Usklađenost s ciljem', language: 'Jezik' }

function Chip({ status, children }: { status: string; children?: React.ReactNode }) {
  return (
    <span className={`chip ${status}`}>
      <span className="dot" /> {children ?? STATUS[status] ?? status}
    </span>
  )
}

export default function RunPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  const [data, setData] = useState<Detail | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [missing, setMissing] = useState(false)

  useEffect(() => {
    const f = new URLSearchParams(window.location.search).get('faza')
    if (f) setSelected(f)
  }, [])

  const choose = (p: string) => {
    setSelected(p)
    const url = new URL(window.location.href)
    url.searchParams.set('faza', p)
    window.history.replaceState(window.history.state, '', url)
  }

  const load = useCallback(async () => {
    const res = await fetch(`/api/runs/${id}`, { cache: 'no-store' })
    if (res.ok) setData(await res.json())
    else if (res.status === 404) setMissing(true)
  }, [id])

  useEffect(() => {
    load()
    const t = setInterval(load, 2500)
    return () => clearInterval(t)
  }, [load])

  const file = useCallback((rel: string) => `/api/files/runs/${id}/${rel}`, [id])

  const act: Act = async (phase, action, feedback) => {
    setMsg(null)
    const res = await fetch(`/api/runs/${id}/phases/${phase}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action, feedback }) })
    const body = await res.json()
    if (!res.ok) setMsg(body.error)
    load()
  }

  async function postFeedback(postId: string, verdict: 'approved' | 'rejected', comment: string) {
    await fetch(`/api/runs/${id}/feedback`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ postId, verdict, comment }) })
    load()
  }

  const focus = useMemo(() => {
    if (!data) return null
    const p = data.phases
    return (
      p.find((x) => ['running', 'queued', 'awaiting_approval', 'failed'].includes(x.status))?.phase ??
      (p.find((x) => x.phase === 'produce')?.status === 'done' ? 'produce' : undefined) ??
      [...p].reverse().find((x) => x.status === 'done')?.phase ??
      'brief'
    )
  }, [data])

  if (missing)
    return (
      <div className="empty-state">
        <span className="empty-icon">
          <Icon name="research" size={26} />
        </span>
        <h1>Izvođenje nije pronađeno</h1>
        <p className="muted">Možda je obrisano ili je poveznica neispravna.</p>
        <a className="btn accent" href="/">
          Natrag na izvođenja
        </a>
      </div>
    )
  if (!data)
    return (
      <div className="skeleton-page" aria-busy="true" aria-label="Učitavam izvođenje">
        <div className="sk sk-eyebrow" />
        <div className="sk sk-title" />
        <div className="sk sk-line" />
        <div className="sk-steps">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="sk sk-step" />
          ))}
        </div>
        <div className="sk sk-panel" />
      </div>
    )
  const current = (selected && data.phases.some((p) => p.phase === selected) ? selected : null) ?? focus ?? 'brief'
  const phase = data.phases.find((p) => p.phase === current)!
  const done = data.phases.filter((p) => p.status === 'done').length
  const byPhase = (p: string) => data.phases.find((x) => x.phase === p)?.output
  const exportOut = byPhase('export')
  const briefOut = byPhase('brief')
  const handle = (() => {
    try {
      return new URL(data.run.brief.instagram).pathname.replaceAll('/', '') || data.run.brief.brand
    } catch {
      return data.run.brief.brand
    }
  })()
  const logo = briefOut?.assets?.logo ? file(briefOut.assets.logo) : undefined

  return (
    <>
      <div className="run-head">
        <div>
          <div className="eyebrow">Instagram recept · {host(data.run.brief.website)}</div>
          <h1>{data.run.brief.brand}</h1>
          <div className="muted small">
            Izvođenje {data.run.id.slice(0, 8)} · {done}/6 faza gotovo
          </div>
        </div>
        <div className="head-actions">
          <div className="head-stats">
            <div>
              <span>Trošak</span>
              <strong>{usd(data.totalCost)}</strong>
            </div>
            <div>
              <span>Rad modela</span>
              <strong>{dur(data.costs.reduce((t, c) => t + c.latency_ms, 0))}</strong>
            </div>
          </div>
          {exportOut && (
            <a className="btn accent head-btn" href={file(exportOut.zip)}>
              <Icon name="download" /> Preuzmi paket
            </a>
          )}
        </div>
      </div>
      <div className="progress">
        <div style={{ width: `${(done / 6) * 100}%` }} />
      </div>

      <div className="stepper">
        {data.phases.map((p, i) => (
          <button key={p.phase} className={`step ${p.phase === current ? 'selected' : ''}`} onClick={() => choose(p.phase)}>
            <span className="step-top">
              <span className="step-icon">
                <Icon name={p.phase} />
              </span>
              <span className="step-num">Faza {i + 1}</span>
            </span>
            <span className="title">{p.title.replace(/^\d+\.\s*/, '')}</span>
            <Chip status={p.status} />
          </button>
        ))}
      </div>

      {msg && <p className="error">{msg}</p>}

      <section className="panel">
        <div className="row spread">
          <div className="row">
            <h2>{phase.title.replace(/^\d+\.\s*/, '')}</h2>
            <Chip status={phase.status} />
          </div>
          {['pending', 'failed', 'done', 'awaiting_approval'].includes(phase.status) && (
            <button className="secondary" onClick={() => act(phase.phase, 'run')}>
              <Icon name={phase.status === 'pending' ? 'play' : 'refresh'} size={16} /> {phase.status === 'pending' ? 'Pokreni' : 'Pokreni ponovno'}
            </button>
          )}
        </div>
        {phase.error && <p className="error">{phase.error}</p>}
        <div style={{ marginTop: 14 }}>
          {phase.output ? (
            <PhaseView phase={phase} file={file} act={act} feedback={data.feedback} postFeedback={postFeedback} plan={byPhase('plan')} qa={byPhase('qa')} handle={handle} logo={logo} />
          ) : (
            <p className="muted">{phase.status === 'running' ? 'Faza je u tijeku…' : 'Rezultat će se pojaviti kad faza završi.'}</p>
          )}
        </div>
        {phase.logs?.length > 0 && (
          <details open={phase.status === 'running'} style={{ marginTop: 16 }}>
            <summary className="muted small">Tehnički zapis izvođenja ({phase.logs.length})</summary>
            <div className="logs" style={{ marginTop: 8 }}>
              {phase.logs.map((l) => `${new Date(l.t).toLocaleTimeString('hr-HR')}  ${l.msg}`).join('\n')}
            </div>
          </details>
        )}
      </section>

      <CostPanel costs={data.costs} />
    </>
  )
}

function PhaseView(props: { phase: Phase; file: (r: string) => string; act: Act; feedback: any[]; postFeedback: (id: string, v: 'approved' | 'rejected', c: string) => void; plan: any; qa: any; handle: string; logo?: string }) {
  const { phase, file } = props
  const o = phase.output
  switch (phase.phase) {
    case 'brief':
      return (
        <div className="grid2">
          <div>
            <p style={{ marginTop: 0 }}>{o.review.summary}</p>
            <div className="kv">
              <b>Publika</b>
              <span>{o.brief.audience}</span>
              <b>Ciljevi</b>
              <span>{o.brief.goals.join(' · ')}</span>
              {o.brief.tone && (
                <>
                  <b>Željeni ton</b>
                  <span>{o.brief.tone}</span>
                </>
              )}
              {o.brief.creativeDirection && (
                <>
                  <b>Kreativni smjer</b>
                  <span>{o.brief.creativeDirection}</span>
                </>
              )}
              <b>Proizvodi</b>
              <span>{o.brief.products.length}</span>
            </div>
            {o.review.gaps.length > 0 && (
              <>
                <h3>Praznine u brifu</h3>
                <ul className="list">{o.review.gaps.map((g: string, i: number) => <li key={i}>{g}</li>)}</ul>
              </>
            )}
          </div>
          <div>
            <h3 style={{ marginTop: 0 }}>Ulazne reference</h3>
            <div className="thumbs">
              <img src={file(o.assets.logo)} alt="logo" />
              {o.assets.screenshots.map((s: string) => <img key={s} src={file(s)} alt="" />)}
            </div>
          </div>
        </div>
      )
    case 'research':
      return <Research o={o} file={file} />
    case 'plan':
      return <Plan o={o} phase={phase} act={props.act} />
    case 'produce':
      return <Produce o={o} file={file} feedback={props.feedback} postFeedback={props.postFeedback} plan={props.plan} qa={props.qa} handle={props.handle} logo={props.logo} />
    case 'qa':
      return <Qa o={o} act={props.act} plan={props.plan} />
    case 'export':
      return (
        <div>
        <div className="row">
          <a className="btn accent" href={file(o.zip)}>
            <Icon name="download" /> Preuzmi paket (ZIP)
          </a>
          {DOCS.map(([f, label]) => (
            <a key={f} className="btn secondary" href={docLink(file(`${o.dir}/${f}`))}>
              <Icon name="brief" size={16} /> {label}
            </a>
          ))}
        </div>
        <Compliance />
        </div>
      )
    default:
      return <pre>{JSON.stringify(o, null, 2)}</pre>
  }
}

function FactList({ facts, kind }: { facts: any[]; kind: 'ok' | 'as' }) {
  if (!facts.length) return <p className="muted small">Nema.</p>
  return (
    <div className="facts">
      {facts.map((f) => (
        <div className="fact" key={f.id}>
          <span className={`icon ${kind}`}>{kind === 'ok' ? <Icon name="check" size={13} /> : 'i'}</span>
          <div>
            {f.claim}
            {f.sources?.[0] && <div className="quote">{f.sources[0].quote ? `„${f.sources[0].quote}”` : sourceLabel(f.sources[0].url)}</div>}
          </div>
        </div>
      ))}
    </div>
  )
}

function Research({ o, file }: { o: any; file: (r: string) => string }) {
  const all = [...o.positioning, ...o.audience, ...o.tone.evidence, ...o.visual.evidence, ...o.contentThemes, ...o.productFacts.flatMap((p: any) => p.facts)]
  const verified = all.filter((f: any) => f.status === 'verified')
  const assumed = all.filter((f: any) => f.status !== 'verified')
  const [showAll, setShowAll] = useState(false)
  const cut = (l: any[]) => (showAll ? l : l.slice(0, 8))
  const swatches: [string, string][] = [
    ['Primarna', o.visual.primaryColor],
    ['Tamna', o.visual.darkColor],
    ['Svijetla', o.visual.lightColor],
    ...o.visual.secondaryColors.map((c: string): [string, string] => ['Sekundarna', c]),
  ]
  return (
    <div>
      <p className="prose" style={{ marginTop: 0 }}>{o.summary}</p>
      <div className="grid2">
        <div className="card">
          <h3 style={{ marginTop: 0 }}>Vizualni identitet</h3>
          <div className="swatches">
            {swatches.map(([label, c], i) => (
              <div key={i}>
                <span className="swatch" style={{ background: c }} />
                <span className="hex">{c.toUpperCase()}</span>
                <span>{label}</span>
              </div>
            ))}
          </div>
          <p className="small muted">Boja teme na webu: <span className="mono">{(o.siteMeta.themeColor ?? '—').toUpperCase()}</span></p>
          <div className="kv">
            <b>Foto stil</b>
            <span>{o.visual.photoStyle}</span>
            <b>Proizvodi</b>
            <span>{o.visual.productDepiction}</span>
          </div>
        </div>
        <div className="card">
          <h3 style={{ marginTop: 0 }}>Ton komunikacije</h3>
          <p style={{ marginTop: 0 }}>
            {o.tone.description}
          </p>
          <div className="row small">
            <span className="chip">obraćanje: „{o.tone.address}”</span>
            {o.tone.vocabulary.slice(0, 5).map((v: string) => (
              <span key={v} className="chip">
                {v}
              </span>
            ))}
          </div>
        </div>
      </div>

      <h3>Proizvodi (strukturirani podaci trgovine)</h3>
      <div className="grid3">
        {o.products.map((p: any) => (
          <div className="card row product-card" key={p.id} style={{ alignItems: 'center', flexWrap: 'nowrap', gap: 16 }}>
            {p.packshot ? <img src={file(p.packshot)} alt="" style={{ height: 84, width: 84, objectFit: 'contain' }} /> : <span className="no-pack">bez čiste<br />fotografije</span>}
            <div>
              <b>{p.name}</b>
              <div className="muted">
                {p.price ? (p.priceHigh && p.priceHigh !== p.price ? `${money(p.price)} – ${money(p.priceHigh, p.currency)}` : money(p.price, p.currency)) : 'cijena nedostupna'} · {SOURCE[p.dataSource] ?? p.dataSource}
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="grid2" style={{ marginTop: 18 }}>
        <div className="card">
          <div className="row spread">
            <h3 style={{ margin: 0 }}>Provjerene činjenice</h3>
            <span className="chip verified">{verified.length}</span>
          </div>
          <p className="small muted">Citat pronađen u spremljenom tekstu izvora.</p>
          <FactList facts={cut(verified)} kind="ok" />
        </div>
        <div className="card">
          <div className="row spread">
            <h3 style={{ margin: 0 }}>Pretpostavke</h3>
            <span className="chip assumption">{assumed.length}</span>
          </div>
          <p className="small muted">Ne koriste se kao činjenice u objavama.</p>
          <FactList facts={cut(assumed)} kind="as" />
          {o.factChecks.length > 0 && (
            <p className="small muted" style={{ marginTop: 12 }}>
              Automatski spušteno na pretpostavku: {o.factChecks.map((n: any) => n.factId).join(', ')}
            </p>
          )}
        </div>
      </div>
      {(verified.length > 8 || assumed.length > 8) && (
        <button className="secondary" style={{ marginTop: 10 }} onClick={() => setShowAll(!showAll)}>
          {showAll ? 'Prikaži manje' : 'Prikaži sve činjenice'}
        </button>
      )}

      <div className="card" style={{ marginTop: 18 }}>
        <h3 style={{ marginTop: 0 }}>Izvori i dokazi</h3>
        {o.sources.map((s: any) => (
          <div className="source" key={s.url}>
            <span>{s.title ?? s.url}</span>
            <span className={`chip ${s.ok ? 'pass' : 'fail'}`}>{s.ok ? 'dohvaćeno' : 'nedostupno'}</span>
          </div>
        ))}
        {o.unavailableSources.map((s: any, i: number) => (
          <div className="source" key={i}>
            <span>{s.source}</span>
            <span className="chip warn" title={s.reason}>
              nedostupno
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}

function Plan({ o, phase, act }: { o: any; phase: Phase; act: Act }) {
  const [fb, setFb] = useState(phase.feedback ?? '')
  return (
    <div>
      <p className="prose" style={{ marginTop: 0 }}>{clean(o.strategy)}</p>
      {phase.status === 'done' && (
        <p className="plan-approved">
          <Icon name="check" size={15} /> Plan je odobren i korišten u izradi objava.
        </p>
      )}
      <div className="grid3">
        {o.posts.map((p: any, i: number) => (
          <div className="card" key={p.id}>
            <div className="row spread">
              <span className="eyebrow">Objava {i + 1}</span>
              <span className="chip">{FORMAT[p.format]}</span>
            </div>
            <h3 style={{ marginTop: 8 }}>{p.title}</h3>
            <span className="chip running">cilj: {p.goal}</span>
            <p>{p.concept}</p>
            <details>
              <summary className="muted">Obrazloženje i tekstovi</summary>
              <p className="muted">{clean(p.rationale)}</p>
              {p.slides && <ol>{p.slides.map((s: any, j: number) => <li key={j}><b>{s.headline}</b> {s.body}</li>)}</ol>}
              {p.hero && <p><b>{p.hero.headline}</b> {p.hero.subline}</p>}
              {p.reel && (
                <ol>
                  {p.reel.scenes.map((s: any, j: number) => <li key={j}>„{s.overlay}”</li>)}
                  <li>Kraj: {p.reel.endcard.headline} / {p.reel.endcard.cta}</li>
                </ol>
              )}
            </details>
          </div>
        ))}
      </div>
      {phase.status === 'awaiting_approval' && (
        <div className="card" style={{ marginTop: 16, borderColor: '#e9d7a8', background: '#fffcf3' }}>
          <b>Plan čeka tvoje odobrenje</b>
          <p className="small muted" style={{ margin: '4px 0 0' }}>
            Odobri plan ili upiši komentar — model će plan doraditi prema njemu.
          </p>
          <textarea value={fb} onChange={(e) => setFb(e.target.value)} placeholder="npr. Karusel neka bude o doručku, reel bez teretane…" style={{ marginTop: 10 }} />
          <div className="row" style={{ marginTop: 10 }}>
            <button className="accent" onClick={() => act('plan', 'approve')}>
              <Icon name="check" size={16} /> Odobri plan i nastavi
            </button>
            <button className="secondary" disabled={!fb.trim()} onClick={() => act('plan', 'regenerate', fb)}>
              Doradi prema komentaru
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

function PhonePreview({ post, file, handle, logo }: { post: any; file: (r: string) => string; handle: string; logo?: string }) {
  const media: string[] = post.format === 'reel' ? post.files.filter((f: string) => f.endsWith('.mp4')) : post.files.filter((f: string) => f.endsWith('.png'))
  const [i, setI] = useState(0)
  const [more, setMore] = useState(false)
  const cur = media[Math.min(i, media.length - 1)]
  const first = post.caption.split('\n')[0]
  return (
    <div className="phone">
      <div className="ig-head">
        <span className="ig-avatar" style={logo ? { backgroundImage: `url(${logo})` } : undefined} />
        {handle}
      </div>
      <div className="ig-media">
        {cur?.endsWith('.mp4') ? <video src={file(cur)} poster={post.cover ? file(post.cover) : undefined} controls playsInline loop /> : <img src={file(cur)} alt={post.altText} />}
        {media.length > 1 && (
          <>
            {i > 0 && (
              <button className="ig-nav l" onClick={() => setI(i - 1)} aria-label="Prethodni">
                ‹
              </button>
            )}
            {i < media.length - 1 && (
              <button className="ig-nav r" onClick={() => setI(i + 1)} aria-label="Sljedeći">
                ›
              </button>
            )}
          </>
        )}
      </div>
      <div className="ig-actions">
        <div>
          <span>♡</span>
          <span>💬</span>
          <span>➤</span>
        </div>
        <span>🔖</span>
      </div>
      {media.length > 1 && (
        <div className="ig-dots" style={{ marginTop: 0 }}>
          {media.map((_, j) => (
            <span key={j} className={j === i ? 'on' : ''} />
          ))}
        </div>
      )}
      <div className="ig-caption">
        <b>{handle}</b> {more ? post.caption : first}
        {more && (
          <>
            {'\n\n'}
            <span className="tags">{post.hashtags.join(' ')}</span>
          </>
        )}{' '}
        {!more && (
          <button className="ig-more" onClick={() => setMore(true)}>
            … više
          </button>
        )}
      </div>
    </div>
  )
}

function Produce({ o, file, feedback, postFeedback, plan, qa, handle, logo }: { o: any; file: (r: string) => string; feedback: any[]; postFeedback: (id: string, v: 'approved' | 'rejected', c: string) => void; plan: any; qa: any; handle: string; logo?: string }) {
  const [comments, setComments] = useState<Record<string, string>>({})
  return (
    <div>
      {o.posts.map((p: any, i: number) => {
        const fb = feedback.filter((f) => f.post_id === p.id)
        const planned = plan?.posts?.find((x: any) => x.id === p.id)
        const q = qa?.posts?.find((x: any) => x.postId === p.id)
        return (
          <div key={p.id} className="post-grid">
            <PhonePreview post={p} file={file} handle={handle} logo={logo} />
            <div>
              <div className="row">
                <span className="eyebrow">Objava {i + 1}</span>
                <span className="chip">{FORMAT[p.format]}</span>
                <span className="chip running">cilj: {p.goal}</span>
                {q && <span className={`chip ${q.passed ? 'pass' : 'warn'}`}>ocjena {num(q.avgScore)}/5</span>}
              </div>
              <h2 style={{ margin: '10px 0 6px' }}>{p.title}</h2>
              {planned && <p className="muted prose">{clean(planned.rationale)}</p>}
              <h3>Odluke tijekom izrade</h3>
              <ul className="list">{p.decisions.map((d: string, j: number) => <li key={j}>{clean(d)}</li>)}</ul>
              <h3>Alt tekst</h3>
              <p className="muted prose">{p.altText}</p>
              <div className="card" style={{ marginTop: 12 }}>
                <b className="small">Povratna informacija urednika</b>
                <p className="small muted" style={{ margin: '2px 0 8px' }}>
                  Komentari odbijenih objava ulaze u sljedeće planove ovog brenda kao „lekcije”.
                </p>
                <textarea value={comments[p.id] ?? ''} onChange={(e) => setComments({ ...comments, [p.id]: e.target.value })} placeholder="Što bi promijenio/la?" />
                <div className="row" style={{ marginTop: 8 }}>
                  <button className="secondary" onClick={() => postFeedback(p.id, 'approved', comments[p.id] ?? '')}>
                    <Icon name="check" size={16} /> Odobri
                  </button>
                  <button className="danger" onClick={() => postFeedback(p.id, 'rejected', comments[p.id] ?? '')}>
                    <Icon name="x" size={16} /> Odbij
                  </button>
                  {fb.map((f, j) => (
                    <span key={j} className={`chip ${f.verdict === 'approved' ? 'pass' : 'fail'}`}>
                      {f.verdict === 'approved' ? 'odobreno' : 'odbijeno'}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )
      })}
    </div>
  )
}

function Qa({ o, act, plan }: { o: any; act: Act; plan: any }) {
  const label = (id: string, i: number) => {
    const f = plan?.posts?.find((p: any) => p.id === id)?.format
    return `Objava ${i + 1}${f ? ` · ${FORMAT[f]}` : ''}`
  }
  const suggestions = o.posts.flatMap((p: any) => [...p.review.issues.map((x: any) => `${p.postId}: ${x.detail}`), ...p.review.suggestions.map((s: string) => `${p.postId}: ${s}`)])
  const color = (v: number) => (v >= 4 ? 'var(--ok)' : v >= 3 ? 'var(--warn)' : 'var(--fail)')
  return (
    <div>
      <div className="qa-summary">
        <Chip status={o.passed ? 'pass' : 'warn'}>{o.passed ? 'sve objave prolaze' : 'neke objave traže pažnju'}</Chip>
        {o.posts.map((p: any, i: number) => (
          <span key={p.postId} className={`chip ${p.passed ? 'pass' : 'warn'}`}>
            <Icon name={p.passed ? 'check' : 'alert'} size={13} /> Objava {i + 1}: {num(p.avgScore)}/5
          </span>
        ))}
      </div>
      <p className="muted small" style={{ margin: '0 0 16px' }}>Prolaz: prosjek najmanje 3,8 i nijedna ocjena ispod 3. Ocjenjuju dva neovisna AI recenzenta, a konačnu odluku donosi urednik.</p>
      <div className="grid3">
        {o.posts.map((p: any, i: number) => {
          const issues = p.checks.filter((c: any) => c.status !== 'pass')
          const ok = p.checks.filter((c: any) => c.status === 'pass')
          return (
            <div className="card qa-card" key={p.postId}>
              <div className="row spread">
                <b>{label(p.postId, i)}</b>
                <span className={`chip ${p.passed ? 'pass' : 'warn'}`}>{num(p.avgScore)}/5</span>
              </div>
              <div style={{ margin: '12px 0 4px' }}>
                {Object.entries(p.review.scores).map(([k, v]) => (
                  <div className="score" key={k}>
                    <span className="muted">{SCORE[k] ?? k}</span>
                    <span className="bar">
                      <div style={{ width: `${(Number(v) / 5) * 100}%`, background: color(Number(v)) }} />
                    </span>
                    <b>{num(Number(v))}</b>
                  </div>
                ))}
              </div>
              {issues.length > 0 && (
                <>
                  <h3>Za doradu</h3>
                  <div className="qa-issues">
                    {issues.map((c: any, j: number) => (
                      <div key={j} className={`qa-issue ${c.status}`}>
                        <b>{c.check}</b>
                        <span>{c.detail}</span>
                      </div>
                    ))}
                  </div>
                </>
              )}
              <details className="qa-ok">
                <summary>
                  <Icon name="check" size={14} /> {ok.length} provjera u redu
                </summary>
                <ul>
                  {ok.map((c: any, j: number) => (
                    <li key={j}>
                      <b>{c.check}:</b> <span className="muted">{c.detail}</span>
                    </li>
                  ))}
                </ul>
              </details>
            </div>
          )
        })}
      </div>
      {suggestions.length > 0 && (
        <div className="row" style={{ marginTop: 18 }}>
          <button className="secondary" onClick={() => act('produce', 'regenerate', suggestions.join('\n'))}>
            <Icon name="refresh" size={16} /> Ponovi izradu uz prijedloge recenzenta
          </button>
          <span className="small muted">Video se uzima iz predmemorije bez troška; slike se izrađuju ponovno prema uputama recenzenta.</span>
        </div>
      )}
    </div>
  )
}

const SERVICE: Record<string, string> = { anthropic: 'Claude', fal: 'fal.ai', google: 'Google' }
const KIND: Record<string, string> = { text: 'tekst', image: 'slike', video: 'video' }
const PHASE_NAME: Record<string, string> = { brief: 'Brif i ulazi', research: 'Analiza brenda', plan: 'Plan sadržaja', produce: 'Izrada objava', qa: 'Provjera kvalitete', export: 'Isporuka' }
const usd = (v: number) => v.toLocaleString('hr-HR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' $'
const dur = (ms: number) => {
  const s = Math.round(ms / 1000)
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s`
}

function CostPanel({ costs }: { costs: any[] }) {
  if (!costs.length) return null
  const rows = Object.keys(PHASE_NAME)
    .map((phase) => {
      const items = costs.filter((c) => c.phase === phase)
      if (!items.length) return null
      const services = items.filter((c) => Number(c.cost) > 0 || c.cached > 0).map((c) => `${SERVICE[c.provider] ?? c.provider} · ${KIND[c.kind] ?? c.kind}`)
      return {
        phase,
        services,
        calls: items.reduce((s, c) => s + c.calls, 0),
        cached: items.reduce((s, c) => s + c.cached, 0),
        cost: items.reduce((s, c) => s + Number(c.cost), 0),
        ms: items.reduce((s, c) => s + c.latency_ms, 0),
      }
    })
    .filter(Boolean) as { phase: string; services: string[]; calls: number; cached: number; cost: number; ms: number }[]
  const total = rows.reduce((t, r) => ({ calls: t.calls + r.calls, cached: t.cached + r.cached, cost: t.cost + r.cost, ms: t.ms + r.ms }), { calls: 0, cached: 0, cost: 0, ms: 0 })
  return (
    <section className="panel">
      <h2>Vrijeme i trošak</h2>
      <p className="muted" style={{ margin: '6px 0 18px' }}>Svaki poziv modela bilježi se s cijenom i trajanjem. Ponovljeni pozivi s istim zahtjevom uzimaju se iz predmemorije i ne naplaćuju se.</p>
      <div className="stats">
        <div><span>Ukupni trošak</span><strong>{usd(total.cost)}</strong></div>
        <div><span>Rad modela</span><strong>{dur(total.ms)}</strong></div>
        <div><span>Pozivi modela</span><strong>{total.calls}</strong></div>
        <div><span>Iz predmemorije</span><strong>{total.cached}</strong></div>
      </div>
      <div className="table-scroll">
      <table className="cost-table">
        <thead>
          <tr>
            <th>Faza</th>
            <th>Usluge</th>
            <th className="num">Pozivi</th>
            <th className="num">Trošak</th>
            <th className="num">Vrijeme</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.phase}>
              <td><b>{PHASE_NAME[r.phase]}</b></td>
              <td>
                <div className="row" style={{ gap: 6 }}>
                  {r.services.map((s) => <span key={s} className="chip">{s}</span>)}
                </div>
              </td>
              <td className="num">{r.calls}{r.cached > 0 && <span className="muted"> ({r.cached} iz predm.)</span>}</td>
              <td className="num cost">{usd(r.cost)}</td>
              <td className="num">{dur(r.ms)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td colSpan={2}><b>Ukupno</b></td>
            <td className="num"><b>{total.calls}</b></td>
            <td className="num cost">{usd(total.cost)}</td>
            <td className="num"><b>{dur(total.ms)}</b></td>
          </tr>
        </tfoot>
      </table>
      </div>
    </section>
  )
}

const CHECK: Record<string, string> = { pass: 'u redu', warn: 'upozorenje', fail: 'nije prošlo' }

const SOURCE: Record<string, string> = { 'json-ld': 'strukturirani podaci', meta: 'meta oznake', html: 'tekst stranice' }
const money = (v: number | string, currency?: string) => {
  const n = Number(v).toLocaleString('hr-HR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  return currency ? `${n} ${currency === 'EUR' ? '€' : currency}` : n
}
const sourceLabel = (url: string) => {
  const m = url.match(/^screenshot:.*?(\d+)\.\w+$/)
  return m ? `Snimka Instagram profila ${Number(m[1])}` : url
}

const num = (v: number | string) => Number(v).toLocaleString('hr-HR', { maximumFractionDigits: 1 })
const host = (u: string) => {
  try {
    return new URL(u).hostname.replace(/^www\./, '')
  } catch {
    return u
  }
}
const clean = (t: string) =>
  String(t)
    .replace(/\s*\((?:f\d+(?:\s*,\s*)?)+\)/g, '')
    .replace(/fal-ai\/veo3\.1\/fast(?:\s*\(fal\))?/gi, 'Veo 3.1 Fast')
    .replace(/fal-ai\/nano-banana-2(?:\/edit)?(?:\s*\(fal\))?/gi, 'Nano Banana 2')
    .replace(/https?:\/\/([^\s/]+)[^\s;,)]*/g, (_m, h: string) => h.replace(/^www\./, ''))
const DOCS: [string, string][] = [
  ['OBJAVE.md', 'Objave i opisi'],
  ['analiza-brenda.md', 'Analiza brenda'],
  ['plan-sadrzaja.md', 'Plan sadržaja'],
  ['provjera-kvalitete.md', 'Provjera kvalitete'],
  ['troskovi.md', 'Vrijeme i trošak'],
]

const COMPLIANCE: [string, string][] = [
  ['Boje i stil brenda', 'Paleta, foto stil i ton izvučeni su iz snimki profila i weba te primijenjeni na svaku objavu.'],
  ['Točan logo', 'Logo se ne generira; kod slaže izvornu datoteku na svaku objavu.'],
  ['Točan proizvod i etiketa', 'Stvarni packshot kao referenca, AI provjera vjernosti etikete i rezervna kartica sa stvarnom fotografijom.'],
  ['Identitet osoba', 'Isto lice ne pojavljuje se u više scena reela; osobe nisu obavezne.'],
  ['Bez izmišljenih podataka', 'Činjenice samo uz doslovni citat iz izvora, cijene samo iz podataka trgovine, bez izjava stvarnih osoba.'],
  ['Vlastita kreativnost', 'Kreativni smjer u brifu, plan koji urednik odobrava i dokumentirana dorada.'],
  ['Demonstracija', 'Ništa se ne objavljuje; rezultat je paket spreman za predaju.'],
]

function Compliance() {
  return (
    <div className="card compliance">
      <h3 style={{ marginTop: 0 }}>Usklađenost sa zadatkom</h3>
      <div className="compliance-grid">
        {COMPLIANCE.map(([t, d]) => (
          <div key={t} className="compliance-item">
            <span className="compliance-icon">
              <Icon name="check" size={14} />
            </span>
            <span>
              <b>{t}</b>
              <span className="muted">{d}</span>
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}

const docLink = (fileUrl: string) => {
  const m = fileUrl.match(/^\/api\/files\/runs\/([^/]+)\/(.*)$/)
  return m ? `/runs/${m[1]}/doc?f=${encodeURIComponent(m[2])}` : fileUrl
}
