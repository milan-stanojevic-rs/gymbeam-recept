'use client'

import Link from 'next/link'
import { use, useEffect, useState } from 'react'
import { Icon } from '../../../icons'

function inline(text: string, key = 0): React.ReactNode[] {
  const out: React.ReactNode[] = []
  const re = /(\*\*[^*]+\*\*|`[^`]+`|https?:\/\/[^\s<)|;]+)/g
  let last = 0
  let m: RegExpExecArray | null
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index))
    const t = m[0]
    if (t.startsWith('**')) out.push(<strong key={`${key}-${m.index}`}>{t.slice(2, -2)}</strong>)
    else if (t.startsWith('`')) out.push(<code key={`${key}-${m.index}`}>{t.slice(1, -1)}</code>)
    else
      out.push(
        <a key={`${key}-${m.index}`} href={t} target="_blank" rel="noreferrer">
          {t.replace(/^https?:\/\/(www\.)?/, '')}
        </a>,
      )
    last = m.index + t.length
  }
  if (last < text.length) out.push(text.slice(last))
  return out
}

const cells = (row: string) => row.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|'))

function render(md: string) {
  const lines = md.split('\n')
  const blocks: React.ReactNode[] = []
  let i = 0
  while (i < lines.length) {
    const line = lines[i]
    if (!line.trim()) {
      i++
      continue
    }
    const h = line.match(/^(#{1,3})\s+(.*)/)
    if (h) {
      const Tag = (`h${h[1].length}` as 'h1' | 'h2' | 'h3')
      blocks.push(<Tag key={i}>{inline(h[2], i)}</Tag>)
      i++
      continue
    }
    if (line.startsWith('|')) {
      const rows: string[] = []
      while (i < lines.length && lines[i].startsWith('|')) rows.push(lines[i++])
      const [head, , ...body] = rows
      blocks.push(
        <div className="doc-table" key={i}>
          <table>
            <thead>
              <tr>{cells(head).map((c, j) => <th key={j}>{inline(c, j)}</th>)}</tr>
            </thead>
            <tbody>
              {body.map((r, k) => (
                <tr key={k}>
                  {cells(r).map((c, j) => (
                    <td key={j}>{c.split('<br>').map((part, n) => <div key={n}>{inline(part, n)}</div>)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      )
      continue
    }
    if (/^[-*]\s+/.test(line)) {
      const items: string[] = []
      while (i < lines.length && /^[-*]\s+/.test(lines[i])) items.push(lines[i++].replace(/^[-*]\s+/, ''))
      blocks.push(<ul key={i} className="list">{items.map((t, j) => <li key={j}>{inline(t, j)}</li>)}</ul>)
      continue
    }
    if (/^\d+\.\s+/.test(line)) {
      const items: string[] = []
      while (i < lines.length && /^\d+\.\s+/.test(lines[i])) items.push(lines[i++].replace(/^\d+\.\s+/, ''))
      blocks.push(<ol key={i} className="list">{items.map((t, j) => <li key={j}>{inline(t, j)}</li>)}</ol>)
      continue
    }
    const para: string[] = []
    while (i < lines.length && lines[i].trim() && !/^(#{1,3}\s|\||[-*]\s|\d+\.\s)/.test(lines[i])) para.push(lines[i++])
    const text = para.join('\n')
    blocks.push(
      <p key={i} className={text.startsWith('#') ? 'doc-tags' : undefined}>
        {para.map((l, j) => (
          <span key={j}>
            {inline(l, j)}
            {j < para.length - 1 && <br />}
          </span>
        ))}
      </p>,
    )
  }
  return blocks
}

export default function DocPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ f?: string }> }) {
  const { id } = use(params)
  const { f = '' } = use(searchParams)
  const [md, setMd] = useState<string | null>(null)
  const [error, setError] = useState(false)
  const url = `/api/files/runs/${id}/${f}`

  useEffect(() => {
    fetch(url, { cache: 'no-store' })
      .then((r) => (r.ok ? r.text() : Promise.reject()))
      .then(setMd)
      .catch(() => setError(true))
  }, [url])

  return (
    <div className="doc-page">
      <div className="doc-bar">
        <Link href={`/runs/${id}`} className="btn secondary">
          ← Natrag na izvođenje
        </Link>
        <a className="btn secondary" href={url} download>
          <Icon name="download" size={16} /> Preuzmi {f.split('/').pop()}
        </a>
      </div>
      <article className="panel doc">
        {error && <p className="error">Dokument nije pronađen.</p>}
        {md === null && !error && <p className="muted">Učitavam…</p>}
        {md !== null && render(md)}
      </article>
    </div>
  )
}
