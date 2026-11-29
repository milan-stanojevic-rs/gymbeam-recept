'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { Icon } from './icons'

interface ExampleBrief {
  brand: string
  instagram: string
  website: string
  market: string
  products: { url: string }[]
  audience: string
  goals: string[]
  tone?: string
  creativeDirection?: string
  inspiration: string[]
  constraints: string[]
}

type Check = { state: 'idle' | 'checking' | 'ok' | 'warn' | 'bad'; text?: string }

const EMPTY = { brand: '', instagram: '', website: '', market: 'Hrvatska', products: '', audience: '', tone: '', creativeDirection: '', goals: '', inspiration: '', constraints: '' }
const lines = (v: string) => v.split('\n').map((s) => s.trim()).filter(Boolean)
const isUrl = (v: string) => /^https?:\/\/[^\s.]+\.[^\s]+$/i.test(v.trim())

function validate(v: typeof EMPTY) {
  const e: Record<string, string> = {}
  if (!v.brand.trim()) e.brand = 'Upiši naziv brenda.'
  if (!v.website.trim()) e.website = 'Upiši adresu web-stranice ili trgovine.'
  else if (!isUrl(v.website)) e.website = 'Adresa mora počinjati s https://'
  if (!v.instagram.trim()) e.instagram = 'Upiši adresu Instagram profila.'
  else if (!/instagram\.com\/[a-z0-9._]+/i.test(v.instagram)) e.instagram = 'Primjer: https://www.instagram.com/gymbeamhr'
  const p = lines(v.products)
  if (!p.length) e.products = 'Dodaj barem jednu poveznicu na proizvod.'
  else if (p.length > 5) e.products = 'Najviše 5 proizvoda.'
  else if (p.some((x) => !isUrl(x))) e.products = 'Svaki redak mora biti poveznica koja počinje s https://'
  if (!v.audience.trim()) e.audience = 'Opiši publiku u jednoj ili dvije rečenice.'
  if (!lines(v.goals).length) e.goals = 'Upiši barem jedan cilj.'
  return e
}

async function checkUrl(url: string): Promise<Check> {
  const r = (await (await fetch(`/api/check-url?url=${encodeURIComponent(url)}`)).json()) as { ok: boolean; partial?: boolean; label?: string; reason?: string }
  if (!r.ok) return { state: 'bad', text: r.reason }
  if (r.partial) return { state: 'warn', text: `${r.label} · Instagram ne dopušta potpunu provjeru, profil potvrđuju snimke` }
  return { state: 'ok', text: r.label }
}

function Status({ check }: { check?: Check }) {
  if (!check || check.state === 'idle') return null
  return (
    <div className={`field-status ${check.state}`}>
      {check.state === 'checking' ? <span className="spinner" /> : <Icon name={check.state === 'ok' ? 'check' : 'alert'} size={15} />}
      <span>{check.state === 'checking' ? 'Provjeravam…' : check.text}</span>
    </div>
  )
}

function Field({ label, hint, optional, error, children }: { label: string; hint?: string; optional?: boolean; error?: string; children: React.ReactNode }) {
  return (
    <div className={`field ${error ? 'has-error' : ''}`}>
      <label>
        {label}
        {optional && <span className="optional">neobavezno</span>}
      </label>
      {children}
      {error && (
        <div className="field-error" role="alert">
          <Icon name="alert" size={14} /> {error}
        </div>
      )}
      {hint && !error && <div className="hint">{hint}</div>}
    </div>
  )
}

function Dropzone({ name, multiple, title, hint, onCount, contain }: { name: string; multiple?: boolean; title: string; hint: string; onCount: (n: number) => void; contain?: boolean }) {
  const [files, setFiles] = useState<{ name: string; url: string }[]>([])
  const [over, setOver] = useState(false)
  useEffect(() => () => files.forEach((f) => URL.revokeObjectURL(f.url)), [files])
  return (
    <div className={`dropzone ${over ? 'over' : ''} ${files.length ? 'filled' : ''}`} onDragEnter={() => setOver(true)} onDragLeave={() => setOver(false)} onDrop={() => setOver(false)}>
      <input
        type="file"
        name={name}
        accept="image/png,image/jpeg,image/webp,image/svg+xml"
        multiple={multiple}
        title={multiple ? 'Odaberi snimke' : 'Odaberi logo'}
        onChange={(e) => {
          const list = Array.from(e.target.files ?? [])
          setFiles(list.map((f) => ({ name: f.name, url: URL.createObjectURL(f) })))
          onCount(list.length)
        }}
      />
      {files.length ? (
        <div className={`drop-previews ${contain ? 'contain' : ''}`}>
          {files.slice(0, 8).map((f) => (
            <img key={f.url} src={f.url} alt={f.name} title={f.name} />
          ))}
          <span className="drop-change">{multiple ? `${files.length} datoteka · promijeni` : 'Promijeni'}</span>
        </div>
      ) : (
        <div className="drop-empty">
          <span className="drop-icon">
            <Icon name="upload" size={20} />
          </span>
          <b>{title}</b>
          <span>{hint}</span>
        </div>
      )}
    </div>
  )
}

export default function NewRunForm() {
  const router = useRouter()
  const [values, setValues] = useState(EMPTY)
  const [useExample, setUseExample] = useState(false)
  const [exampleLoaded, setExampleLoaded] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [checks, setChecks] = useState<Record<string, Check>>({})
  const [uploads, setUploads] = useState({ logo: 0, screenshots: 0 })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const seq = useRef<Record<string, number>>({})

  const set = (k: keyof typeof EMPTY) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    setValues({ ...values, [k]: e.target.value })
    if (checks[k]) setChecks({ ...checks, [k]: { state: 'idle' } })
    if (errors[k]) setErrors({ ...errors, [k]: '' })
  }

  async function verify(key: 'website' | 'instagram' | 'products', raw: string) {
    const urls = key === 'products' ? lines(raw) : [raw.trim()].filter(Boolean)
    if (!urls.length) return setChecks((c) => ({ ...c, [key]: { state: 'idle' } }))
    const id = (seq.current[key] = (seq.current[key] ?? 0) + 1)
    setChecks((c) => ({ ...c, [key]: { state: 'checking' } }))
    const results = await Promise.all(urls.map(checkUrl))
    if (id !== seq.current[key]) return
    let result: Check
    if (key === 'products') {
      const bad = results.map((r, i) => (r.state === 'bad' ? i + 1 : 0)).filter(Boolean)
      if (urls.length > 5) result = { state: 'bad', text: 'Najviše 5 proizvoda' }
      else if (bad.length) result = { state: 'bad', text: `Ne učitava se: ${bad.map((n) => `${n}. redak`).join(', ')}` }
      else result = { state: 'ok', text: urls.length === 1 ? 'Proizvod je dostupan' : `Svih ${urls.length} proizvoda je dostupno` }
    } else result = results[0]
    setChecks((c) => ({ ...c, [key]: result }))
  }

  async function loadExample() {
    const b = (await (await fetch('/api/example-brief')).json()) as ExampleBrief
    const next = {
      brand: b.brand,
      instagram: b.instagram,
      website: b.website,
      market: b.market,
      products: b.products.map((p) => p.url).join('\n'),
      audience: b.audience,
      tone: b.tone ?? '',
      creativeDirection: b.creativeDirection ?? '',
      goals: b.goals.join('\n'),
      inspiration: b.inspiration.join('\n'),
      constraints: b.constraints.join('\n'),
    }
    setValues(next)
    setUseExample(true)
    setExampleLoaded(true)
    verify('website', next.website)
    verify('instagram', next.instagram)
    verify('products', next.products)
  }

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError(null)
    const form = e.currentTarget
    const found = validate(values)
    setErrors(found)
    const first = Object.keys(found).find((k) => found[k])
    if (first) {
      const el = form.querySelector<HTMLElement>(`[name="${first}"]`)
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      el?.focus({ preventScroll: true })
      return
    }
    if (!useExample && (!uploads.logo || uploads.screenshots < 4)) {
      setError('Dodaj logo i barem 4 snimke Instagram profila ili uključi ulaze iz primjera.')
      return
    }
    if (Object.values(checks).some((c) => c.state === 'bad')) {
      setError('Neke adrese se ne učitavaju. Ispravi ih prije pokretanja.')
      return
    }
    setBusy(true)
    const res = await fetch('/api/runs', { method: 'POST', body: new FormData(form) })
    const data = (await res.json()) as { id?: string; error?: string }
    setBusy(false)
    if (data.id) router.push(`/runs/${data.id}`)
    else setError(data.error ?? 'Pokretanje nije uspjelo.')
  }

  return (
    <form className="panel form fade-up" onSubmit={submit} noValidate>
      <div className="form-head">
        <h2>Novi brif</h2>
        <p className="muted">Recept radi za bilo koji brend. Ispuni četiri koraka ili kreni od primjera.</p>
      </div>
      <div className={`example ${exampleLoaded ? 'loaded' : ''}`}>
        <span className="example-icon">
          <Icon name={exampleLoaded ? 'check' : 'produce'} size={18} />
        </span>
        <span className="example-text">
          <b>{exampleLoaded ? 'Primjer je učitan' : 'Primjer: GymBeam Hrvatska'}</b>
          <span>{exampleLoaded ? 'Pregledaj polja i pokreni recept.' : 'Tri proizvoda, publika, ciljevi i vizualni ulazi su pripremljeni.'}</span>
        </span>
        {!exampleLoaded && (
          <button type="button" className="example-btn" onClick={loadExample}>
            Učitaj primjer <Icon name="arrow" size={16} />
          </button>
        )}
      </div>

      <section className="fs">
        <h3 className="fs-title">
          <span className="legend-num">1</span>Brend
        </h3>
        <Field label="Naziv brenda" error={errors.brand}>
          <input type="text" name="brand" value={values.brand} onChange={set('brand')} placeholder="npr. GymBeam Hrvatska" required />
        </Field>
        <div className="grid2">
          <Field label="Web-stranica ili trgovina" error={errors.website}>
            <input type="url" name="website" value={values.website} onChange={set('website')} onBlur={(e) => verify('website', e.target.value)} placeholder="https://gymbeam.hr" required />
            <Status check={checks.website} />
          </Field>
          <Field label="Instagram profil" error={errors.instagram}>
            <input type="url" name="instagram" value={values.instagram} onChange={set('instagram')} onBlur={(e) => verify('instagram', e.target.value)} placeholder="https://www.instagram.com/gymbeamhr" required />
            <Status check={checks.instagram} />
          </Field>
        </div>
      </section>

      <section className="fs">
        <h3 className="fs-title">
          <span className="legend-num">2</span>Proizvodi i publika
        </h3>
        <Field label="Proizvodi za promociju" hint="Od 1 do 5 poveznica, svaka u novom retku." error={errors.products}>
          <textarea name="products" value={values.products} onChange={set('products')} onBlur={(e) => verify('products', e.target.value)} placeholder={'https://gymbeam.hr/proizvod-1\nhttps://gymbeam.hr/proizvod-2'} required />
          <Status check={checks.products} />
        </Field>
        <Field label="Publika" error={errors.audience}>
          <textarea name="audience" value={values.audience} onChange={set('audience')} placeholder="npr. rekreativci od 20 do 40 godina koji treniraju 2–5 puta tjedno" required />
        </Field>
        <Field label="Ciljevi" hint="Svaki cilj u novom retku." error={errors.goals}>
          <textarea name="goals" value={values.goals} onChange={set('goals')} placeholder={'npr. više spremanja objava\ninteres za kupnju proizvoda'} required />
        </Field>
      </section>

      <section className="fs">
        <h3 className="fs-title">
          <span className="legend-num">3</span>Smjer
        </h3>
        <div className="grid2">
          <Field label="Željeni ton" optional>
            <textarea name="tone" value={values.tone} onChange={set('tone')} placeholder="npr. izravan i motivirajući, bez pretjerivanja" />
          </Field>
          <Field label="Kreativni smjer" optional>
            <textarea name="creativeDirection" value={values.creativeDirection} onChange={set('creativeDirection')} placeholder="npr. stvarne situacije, prirodno svjetlo" />
          </Field>
        </div>
        <div className="grid2">
          <Field label="Uzori i inspiracija" hint="Svaki uzor u novom retku." optional>
            <textarea name="inspiration" value={values.inspiration} onChange={set('inspiration')} placeholder={'npr. edukativni karuseli\nkratki video iz stvarnog života'} />
          </Field>
          <Field label="Ograničenja" hint="Svako ograničenje u novom retku." optional>
            <textarea name="constraints" value={values.constraints} onChange={set('constraints')} placeholder={'npr. bez zdravstvenih tvrdnji\nbez izmišljenih cijena'} />
          </Field>
        </div>
      </section>

      <section className="fs">
        <h3 className="fs-title">
          <span className="legend-num">4</span>Vizualni ulazi
        </h3>
        <p className="muted fieldset-note">Snimke profila su izvor za analizu vizualnog identiteta jer Instagram ne dopušta automatsko preuzimanje objava.</p>
        <div className="grid-uploads">
          <Field label="Logo">
            <Dropzone name="logo" contain title="Dodaj logo" hint="PNG, JPG ili SVG" onCount={(n) => setUploads((u) => ({ ...u, logo: n }))} />
          </Field>
          <Field label="Snimke Instagram profila i objava">
            <Dropzone name="screenshots" multiple title="Dodaj 4 do 8 snimki" hint="Povuci datoteke ovdje ili klikni" onCount={(n) => setUploads((u) => ({ ...u, screenshots: n }))} />
          </Field>
        </div>
        <label className="check">
          <input type="checkbox" name="useExampleAssets" checked={useExample} onChange={(e) => setUseExample(e.target.checked)} />
          <span>
            <b>Koristi ulaze iz primjera</b>
            <span className="muted">Logo i snimke GymBeam HR koriste se ako ne dodaš vlastite.</span>
          </span>
        </label>
        <label className="check">
          <input type="checkbox" name="autoApprove" />
          <span>
            <b>Preskoči ručno odobravanje plana</b>
            <span className="muted">Recept ide do kraja bez zaustavljanja. Preporuka je ostaviti isključeno.</span>
          </span>
        </label>
      </section>

      <input type="hidden" name="market" value={values.market} />
      {error && <p className="error">{error}</p>}
      <div className="form-foot">
        <button className="accent big" disabled={busy}>
          {busy ? <span className="spinner light" /> : <Icon name="play" size={16} />}
          {busy ? 'Pokrećem…' : 'Pokreni recept'}
        </button>
        <span className="muted small">Prvo izvođenje za GymBeam HR: oko 25 minuta i 9,34 $.</span>
      </div>
    </form>
  )
}
