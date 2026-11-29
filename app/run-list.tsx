'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { Icon } from './icons'

type Run = { id: string; brand: string; createdAt: string; cost: number; done: number; busy: boolean; queued: boolean }

export default function RunList({ runs }: { runs: Run[] }) {
  const router = useRouter()
  const [confirm, setConfirm] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function remove(id: string) {
    setBusy(true)
    setError(null)
    const res = await fetch(`/api/runs/${id}`, { method: 'DELETE' })
    setBusy(false)
    setConfirm(null)
    if (!res.ok) setError((await res.json()).error ?? 'Brisanje nije uspjelo.')
    router.refresh()
  }

  return (
    <div className="panel runs-panel fade-up" style={{ animationDelay: '.12s' }}>
      <h2>Izvođenja</h2>
      <p className="muted">Izvođenje u tijeku ne može se obrisati.</p>
      {runs.length === 0 && <p className="muted">Još nema izvođenja. Ispuni brif ili učitaj primjer.</p>}
      {error && <p className="error">{error}</p>}
      <div className="runs">
        {runs.map((r) => {
          const status = r.busy ? ['running', 'u tijeku'] : r.queued ? ['queued', 'na čekanju'] : r.done === 6 ? ['done', 'gotovo'] : ['', `${r.done} od 6 faza`]
          return (
            <div key={r.id} className="run-item">
              <Link href={`/runs/${r.id}`} className="run-main">
                <b>{r.brand}</b>
                <span className="run-meta">
                  {new Date(r.createdAt).toLocaleString('hr-HR', { day: 'numeric', month: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                  <span>·</span>
                  {r.cost.toLocaleString('hr-HR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} $
                </span>
              </Link>
              <span className={`chip ${status[0]}`}>
                <span className="dot" />
                {status[1]}
              </span>
              {confirm === r.id ? (
                <span className="confirm">
                  <button className="danger-solid" disabled={busy} onClick={() => remove(r.id)}>
                    Obriši
                  </button>
                  <button className="secondary" disabled={busy} onClick={() => setConfirm(null)}>
                    Odustani
                  </button>
                </span>
              ) : (
                <button className="icon-btn" title="Obriši izvođenje" aria-label="Obriši izvođenje" disabled={r.busy} onClick={() => setConfirm(r.id)}>
                  <Icon name="trash" />
                </button>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
