import type { ContentPlan, Fact, PostFormat } from '../schemas'

export function validatePlan(plan: ContentPlan, opts: { formats: PostFormat[]; productIds: string[]; factIds: string[]; maxScenes: number }) {
  const errors: string[] = []
  const ids = plan.posts.map((p) => p.id).sort()
  if (ids.join() !== 'post-1,post-2,post-3') errors.push('Objave moraju imati id post-1, post-2 i post-3, svaki jednom.')

  const wanted = [...opts.formats].sort().join()
  const got = plan.posts.map((p) => p.format).sort().join()
  if (wanted !== got) errors.push(`Formati moraju biti točno: ${opts.formats.join(', ')}.`)

  for (const p of plan.posts) {
    for (const pid of p.productIds) if (!opts.productIds.includes(pid)) errors.push(`${p.id}: nepoznat productId "${pid}". Dopušteni: ${opts.productIds.join(', ')}.`)
    for (const fid of [...p.factIds, ...(p.slides ?? []).flatMap((s) => s.factIds ?? [])])
      if (!opts.factIds.includes(fid)) errors.push(`${p.id}: factId "${fid}" nije među provjerenim činjenicama.`)

    if (p.format === 'carousel') {
      const s = p.slides ?? []
      if (s.length < 5 || s.length > 8) errors.push(`${p.id}: karusel treba 5–8 slajdova (ima ${s.length}).`)
      if (s[0]?.kind !== 'cover') errors.push(`${p.id}: prvi slajd mora biti cover.`)
      if (s.at(-1)?.kind !== 'product') errors.push(`${p.id}: zadnji slajd mora biti product.`)
      s.forEach((sl, i) => {
        if (sl.kind === 'content' && !sl.body) errors.push(`${p.id}: slajd ${i + 1} (content) nema body.`)
        if (wordCount(sl.headline) > 9) errors.push(`${p.id}: naslov slajda ${i + 1} je predug (max 9 riječi).`)
        if (sl.body && wordCount(sl.body) > 35) errors.push(`${p.id}: tekst slajda ${i + 1} je predug (max 35 riječi).`)
      })
    }
    if (p.format === 'single' && !p.hero) errors.push(`${p.id}: single objava treba "hero" tekst.`)
    if (p.format === 'reel') {
      const scenes = p.reel?.scenes ?? []
      if (!p.reel) errors.push(`${p.id}: reel treba "reel" blok.`)
      else if (scenes.length < 1 || scenes.length > opts.maxScenes) errors.push(`${p.id}: reel treba 1–${opts.maxScenes} scena (ima ${scenes.length}).`)
    }
  }
  return errors
}

export const wordCount = (s: string) => s.trim().split(/\s+/).filter(Boolean).length

const PRICE_RE = /(\d{1,4}(?:[.,]\d{1,2})?)\s?(?:€|eur\b|eura\b|kn\b)/gi

export function findPrices(text: string) {
  return [...text.matchAll(PRICE_RE)].map((m) => Number(m[1].replace(',', '.')))
}

export function checkCaption(input: { caption: string; hashtags: string[]; verifiedPrices: number[] }) {
  const issues: { severity: 'fail' | 'warn'; detail: string }[] = []
  const full = `${input.caption}\n\n${input.hashtags.join(' ')}`
  if (full.length > 2200) issues.push({ severity: 'fail', detail: `Opis ima ${full.length} znakova (Instagram limit 2200).` })
  if (input.hashtags.length > 30) issues.push({ severity: 'fail', detail: `Previše hashtagova (${input.hashtags.length}, limit 30).` })
  if (input.hashtags.length > 15) issues.push({ severity: 'warn', detail: 'Više od 15 hashtagova djeluje kao spam.' })
  const bad = input.hashtags.filter((h) => !/^#[\p{L}\p{N}_]+$/u.test(h))
  if (bad.length) issues.push({ severity: 'fail', detail: `Neispravni hashtagovi: ${bad.join(', ')}` })
  for (const p of findPrices(input.caption))
    if (!input.verifiedPrices.some((v) => Math.abs(v - p) < 0.01))
      issues.push({ severity: 'fail', detail: `Cijena ${p} nije potvrđena u strukturiranim podacima trgovine.` })
  const firstLine = input.caption.split('\n')[0] ?? ''
  if (firstLine.length > 125) issues.push({ severity: 'warn', detail: 'Prvi red je dulji od ~125 znakova i bit će skraćen u feedu.' })
  return issues
}

export function factIndex(facts: Fact[]) {
  return new Map(facts.map((f) => [f.id, f]))
}
