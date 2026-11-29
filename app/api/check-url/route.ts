import { NextResponse } from 'next/server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const PRIVATE = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|0\.|\[::1\]|.*\.local$)/i
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Safari/537.36'

export async function GET(req: Request) {
  const raw = new URL(req.url).searchParams.get('url') ?? ''
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    return NextResponse.json({ ok: false, reason: 'Neispravna adresa' })
  }
  if (!/^https?:$/.test(url.protocol) || PRIVATE.test(url.hostname)) return NextResponse.json({ ok: false, reason: 'Adresa nije dopuštena' })

  const instagram = /(^|\.)instagram\.com$/i.test(url.hostname)
  if (instagram) {
    const handle = url.pathname.split('/').filter(Boolean)[0]
    if (!handle || !/^[a-z0-9._]{1,30}$/i.test(handle)) return NextResponse.json({ ok: false, reason: 'Nedostaje korisničko ime profila' })
  }

  try {
    const res = await fetch(url, { redirect: 'follow', headers: { 'user-agent': UA, 'accept-language': 'hr,en;q=0.8' }, signal: AbortSignal.timeout(8000) })
    if (res.status === 404 || res.status === 410) return NextResponse.json({ ok: false, reason: instagram ? 'Profil nije pronađen' : 'Stranica ne postoji (404)' })
    if (instagram) {
      const html = res.ok ? await res.text() : ''
      if (/Sorry, this page isn&#039;t available|Page Not Found/i.test(html)) return NextResponse.json({ ok: false, reason: 'Profil nije pronađen' })
      return NextResponse.json({ ok: true, partial: !res.ok, label: `@${url.pathname.split('/').filter(Boolean)[0]}` })
    }
    if (!res.ok) return NextResponse.json({ ok: false, reason: `Stranica je vratila ${res.status}` })
    const html = await res.text()
    const title = html.match(/<title[^>]*>([^<]{1,120})<\/title>/i)?.[1]?.trim()
    return NextResponse.json({ ok: true, label: title ? decode(title) : url.hostname })
  } catch {
    return NextResponse.json({ ok: false, reason: 'Stranica se ne učitava' })
  }
}

const decode = (s: string) =>
  s.replace(/&amp;/g, '&').replace(/&#0?39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ')
