import { describe, expect, it } from 'vitest'
import { costOf } from '../src/lib/costs'
import { checkCaption, findPrices, validatePlan } from '../src/lib/rules'
import { verifyFacts } from '../src/lib/facts'
import type { BrandAnalysisLLM, ContentPlan } from '../src/schemas'

const prices = { anthropicInputPerMTok: 3, anthropicOutputPerMTok: 15, image: 0.07, videoPerSecond: 0.15 }

describe('troškovi', () => {
  it('računa tekst, slike i video', () => {
    expect(costOf({ provider: 'anthropic', kind: 'text', inputTokens: 1_000_000, outputTokens: 100_000 }, prices)).toBe(4.5)
    expect(costOf({ provider: 'google', kind: 'image', units: 3 }, prices)).toBe(0.21)
    expect(costOf({ provider: 'google', kind: 'video', units: 8 }, prices)).toBe(1.2)
  })
})

describe('opis objave', () => {
  it('odbija neprovjerenu cijenu', () => {
    const issues = checkCaption({ caption: 'Sada samo 19,90 € 🔥', hashtags: ['#gymbeam'], verifiedPrices: [24.95] })
    expect(issues.some((i) => i.severity === 'fail' && i.detail.includes('19.9'))).toBe(true)
  })

  it('prihvaća provjerenu cijenu i ispravne hashtagove', () => {
    expect(checkCaption({ caption: 'Just Whey za 24,95 €', hashtags: ['#gymbeam', '#protein'], verifiedPrices: [24.95] })).toEqual([])
  })

  it('hvata neispravne hashtagove i previše hashtagova', () => {
    const many = Array.from({ length: 31 }, (_, i) => `#tag${i}`)
    const issues = checkCaption({ caption: 'x', hashtags: [...many, '#ne valja'], verifiedPrices: [] })
    expect(issues.filter((i) => i.severity === 'fail')).toHaveLength(2)
  })

  it('pronalazi cijene u tekstu', () => {
    expect(findPrices('od 4,90 € do 29.99 EUR')).toEqual([4.9, 29.99])
  })
})

const basePlan = (): ContentPlan => ({
  strategy: 's',
  posts: [
    {
      id: 'post-1', format: 'carousel', goal: 'spremanja', goalDetail: 'g', title: 't', concept: 'c', rationale: 'r', productIds: ['just-whey'], scenePrompt: 'p', captionBrief: 'b', factIds: ['f1'],
      slides: [
        { kind: 'cover', headline: 'Naslov', body: 'kicker', factIds: [] },
        { kind: 'content', headline: 'A', body: 'tekst', factIds: [] },
        { kind: 'content', headline: 'B', body: 'tekst', factIds: [] },
        { kind: 'content', headline: 'C', body: 'tekst', factIds: [] },
        { kind: 'product', headline: 'P', body: 'a • b', factIds: ['f1'] },
      ],
    },
    { id: 'post-2', format: 'single', goal: 'kupnja', goalDetail: 'g', title: 't', concept: 'c', rationale: 'r', productIds: ['just-whey'], scenePrompt: 'p', captionBrief: 'b', factIds: [], hero: { headline: 'H' } },
    {
      id: 'post-3', format: 'reel', goal: 'doseg', goalDetail: 'g', title: 't', concept: 'c', rationale: 'r', productIds: ['just-whey'], scenePrompt: 'p', captionBrief: 'b', factIds: [],
      reel: { scenes: [{ prompt: 'x', overlay: 'y' }], endcard: { headline: 'e', cta: 'c' }, coverTitle: 'ct' },
    },
  ],
})

const opts = { formats: ['carousel', 'single', 'reel'] as const, productIds: ['just-whey'], factIds: ['f1'], maxScenes: 2 }

describe('validacija plana', () => {
  it('prihvaća ispravan plan', () => {
    expect(validatePlan(basePlan(), { ...opts, formats: [...opts.formats] })).toEqual([])
  })

  it('odbija nepoznat proizvod, neprovjerenu činjenicu i predugi reel', () => {
    const p = basePlan()
    p.posts[1].productIds = ['nepostojeci']
    p.posts[0].factIds = ['f9']
    p.posts[2].reel!.scenes = [1, 2, 3].map(() => ({ prompt: 'x', overlay: 'y' }))
    const errors = validatePlan(p, { ...opts, formats: [...opts.formats] })
    expect(errors.join('\n')).toMatch(/nepostojeci/)
    expect(errors.join('\n')).toMatch(/f9/)
    expect(errors.join('\n')).toMatch(/1–2 scena/)
  })
})

describe('provjera činjenica', () => {
  it('spušta "verified" bez pronađenog citata na pretpostavku', () => {
    const fact = (id: string, quote?: string, url = 'https://gymbeam.hr/a') => ({ id, claim: id, status: 'verified' as const, sources: [{ url, quote }] })
    const a = {
      summary: '', positioning: [fact('f1', 'brza dostava od 24h'), fact('f2', 'izmišljeni citat'), fact('f3')], audience: [],
      tone: { description: '', address: 'ti', vocabulary: [], emoji: '', evidence: [fact('f4', undefined, 'screenshot:instagram-01.png')] },
      visual: { primaryColor: '#ff8c32', secondaryColors: [], darkColor: '#111111', lightColor: '#ffffff', typography: '', photoStyle: '', people: '', productDepiction: '', evidence: [] },
      contentThemes: [], productFacts: [], opportunities: [], doNot: [], unavailableSources: [],
    } as BrandAnalysisLLM
    const notes = verifyFacts(a, () => 'Brza dostava od 24h na cijelom teritoriju', ['instagram-01.png'])
    expect(notes.map((n) => n.factId)).toEqual(['f2', 'f3'])
    expect(a.positioning.map((f) => f.status)).toEqual(['verified', 'assumption', 'assumption'])
    expect(a.tone.evidence[0].status).toBe('verified')
  })
})
