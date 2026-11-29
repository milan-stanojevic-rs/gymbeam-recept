import type { BrandAnalysisLLM, Fact, FactCheckNote } from '../schemas'
import { quoteInText } from './text'

export function allFacts(a: BrandAnalysisLLM): Fact[] {
  return [
    ...a.positioning,
    ...a.audience,
    ...a.tone.evidence,
    ...a.visual.evidence,
    ...a.contentThemes,
    ...a.productFacts.flatMap((p) => p.facts),
  ]
}

export function verifyFacts(a: BrandAnalysisLLM, getText: (url: string) => string | undefined, screenshotNames: string[]) {
  const notes: FactCheckNote[] = []
  for (const fact of allFacts(a)) {
    if (fact.status !== 'verified') continue
    const reasons: string[] = []
    let ok = false
    for (const src of fact.sources) {
      if (src.url.startsWith('screenshot:')) {
        if (screenshotNames.includes(src.url.slice('screenshot:'.length).trim())) ok = true
        else reasons.push(`nepoznat screenshot ${src.url}`)
        continue
      }
      const text = getText(src.url)
      if (text === undefined) reasons.push(`izvor ${src.url} nije dohvaćen tijekom analize`)
      else if (!src.quote) reasons.push(`nema citata za ${src.url}`)
      else if (!quoteInText(src.quote, text)) reasons.push(`citat nije pronađen na ${src.url}`)
      else ok = true
    }
    if (!ok) {
      fact.status = 'assumption'
      notes.push({ factId: fact.id, from: 'verified', to: 'assumption', reason: reasons.join('; ') || 'bez izvora' })
    }
  }
  return notes
}
