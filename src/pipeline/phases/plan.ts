import { structured, textBlock } from '../../ai/anthropic'
import { config } from '../../config'
import { recentRejections } from '../../db/repo'
import { validatePlan } from '../../lib/rules'
import { prompt } from '../../prompts'
import { ContentPlan, type BrandAnalysis, type Fact } from '../../schemas'
import { allFacts } from '../../lib/facts'
import type { PhaseDef } from '../types'

export const factLine = (f: Fact) => `${f.id} [${f.status}] ${f.claim}`

export function verifiedFacts(a: BrandAnalysis) {
  return allFacts(a).filter((f) => f.status === 'verified')
}

export function brandSheet(a: BrandAnalysis) {
  return [
    `SAŽETAK: ${a.summary}`,
    `TON: ${a.tone.description} | obraćanje: ${a.tone.address} | rječnik: ${a.tone.vocabulary.join(', ')} | emoji: ${a.tone.emoji}`,
    `VIZUAL: primarna ${a.visual.primaryColor}, tamna ${a.visual.darkColor}, svijetla ${a.visual.lightColor}, sekundarne ${a.visual.secondaryColors.join(', ')}`,
    `FOTO STIL: ${a.visual.photoStyle}`,
    `OSOBE: ${a.visual.people}`,
    `PRIKAZ PROIZVODA: ${a.visual.productDepiction}`,
    `PRILIKE: ${a.opportunities.join(' | ')}`,
    `IZBJEGAVATI: ${a.doNot.join(' | ')}`,
  ].join('\n')
}

export const planPhase: PhaseDef = {
  id: 'plan',
  deps: ['research'],
  needsApproval: true,
  summary: 'Osmišljava tri objave (cilj, format, koncept, obrazloženje, tekstovi slajdova, promptovi scena). Čeka ljudsko odobrenje.',
  async run(ctx) {
    const analysis = await ctx.output<BrandAnalysis>('research')
    const facts = verifiedFacts(analysis)
    const lessons = await recentRejections(ctx.brief.brand).catch(() => [])
    const products = analysis.products.map((p) => ({ id: p.id, name: p.name, price: p.price ? (p.priceHigh && p.priceHigh !== p.price ? `${p.price}–${p.priceHigh} ${p.currency ?? ''} ovisno o pakiranju` : `${p.price} ${p.currency ?? ''}`) : 'nepoznato', packshot: !!p.packshot, url: p.url }))

    const plan = await structured(ctx.scope, {
      name: 'submit_plan',
      description: 'Predaj plan tri objave.',
      schema: ContentPlan,
      system: prompt('03-plan', { maxScenes: config.reel.maxScenes, formats: ctx.brief.formats.join(', ') }),
      content: [
        textBlock(
          [
            `BRIF:\n${JSON.stringify({ brand: ctx.brief.brand, audience: ctx.brief.audience, tone: ctx.brief.tone, creativeDirection: ctx.brief.creativeDirection, goals: ctx.brief.goals, inspiration: ctx.brief.inspiration, constraints: ctx.brief.constraints, market: ctx.brief.market }, null, 2)}`,
            `PROFIL BRENDA:\n${brandSheet(analysis)}`,
            `PROVJERENE ČINJENICE (smiješ koristiti samo ove):\n${facts.map(factLine).join('\n')}`,
            `PROIZVODI:\n${JSON.stringify(products, null, 2)}`,
            lessons.length ? `LEKCIJE IZ ODBIJENIH OBJAVA OVOG BRENDA:\n${lessons.map((l) => `- ${l.comment}`).join('\n')}` : '',
            ctx.feedback ? `KOMENTAR UREDNIKA NA PRETHODNU VERZIJU PLANA (obavezno uvaži):\n${ctx.feedback}` : '',
          ]
            .filter(Boolean)
            .join('\n\n'),
        ),
      ],
      validate: (p) =>
        validatePlan(p, { formats: ctx.brief.formats, productIds: products.map((x) => x.id), factIds: facts.map((f) => f.id), maxScenes: config.reel.maxScenes }),
      maxTokens: 10000,
    })
    plan.posts.sort((a, b) => a.id.localeCompare(b.id))
    return plan
  },
}
