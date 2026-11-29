import type { BrandAnalysis, ContentPlan, Fact } from '../schemas'
import type { QaOutput } from './phases/qa'
import type { ProduceOutput } from './phases/produce'

const STATUS: Record<Fact['status'], string> = { verified: '✅ provjereno', assumption: '⚠️ pretpostavka', unavailable: '⛔ nedostupno' }
const esc = (s: string) => s.replace(/\|/g, '\\|').replace(/\n/g, ' ')
export const num = (v: number | string, d = 2) => Number(v).toLocaleString('hr-HR', { minimumFractionDigits: 0, maximumFractionDigits: d })
const money = (v: number | string) => `${Number(v).toLocaleString('hr-HR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`
const SOURCE: Record<string, string> = { 'json-ld': 'strukturirani podaci (JSON-LD)', meta: 'meta oznake', html: 'tekst stranice' }
const src = (url: string) => {
  const m = url.match(/^screenshot:(.*?(\d+)\.\w+)$/)
  return m ? `snimka profila ${Number(m[2])} (\`ulazi/${m[1]}\`)` : url
}
const pretty = (t: string) =>
  t.replace(/fal-ai\/veo3\.1\/fast(?:\s*\(fal\))?/gi, 'Veo 3.1 Fast').replace(/fal-ai\/nano-banana-2(?:\/edit)?(?:\s*\(fal\))?/gi, 'Nano Banana 2')
const SCORE: Record<string, string> = { brandConsistency: 'Dosljednost brendu', productFidelity: 'Vjernost proizvoda', legibility: 'Čitljivost', goalFit: 'Usklađenost s ciljem', language: 'Jezik' }
const CHECK: Record<string, string> = { pass: '✅ u redu', warn: '⚠️ upozorenje', fail: '❌ nije prošlo' }
const shortName = (n: string) => n.replace(/\s*[-–]\s*GymBeam$/i, '')
const productName = (a: Pick<BrandAnalysis, 'products'> | undefined, id: string) => {
  const p = a?.products.find((x) => x.id === id)
  return p ? shortName(p.name) : id
}
const goalLine = (goal: string, detail: string) => {
  const d = detail.replace(/^Cilj (?:je|su)[^:]{0,60}:\s*/, '')
  return `${goal} — ${d.charAt(0).toUpperCase()}${d.slice(1)}`
}

function factTable(title: string, facts: Fact[]) {
  if (!facts.length) return ''
  const rows = facts.map((f) => `| ${f.id} | ${esc(f.claim)} | ${STATUS[f.status]} | ${f.sources.map((s) => (s.quote ? `${src(s.url)} — „${esc(s.quote)}”` : src(s.url))).join('<br>')} |`)
  return `### ${title}\n\n| ID | Tvrdnja | Status | Izvor i citat |\n|---|---|---|---|\n${rows.join('\n')}\n`
}

export function analysisMarkdown(a: BrandAnalysis) {
  return [
    `# Analiza brenda\n\n${a.summary}`,
    `## Proizvodi (strukturirani podaci dohvaćeni kodom)\n\n| Proizvod | Cijena | Dostupnost | Izvor podataka | URL |\n|---|---|---|---|---|\n${a.products
      .map((p) => `| ${esc(p.name)} | ${p.price ? (p.priceHigh && p.priceHigh !== p.price ? `${money(p.price)} – ${money(p.priceHigh)} (ovisno o pakiranju)` : money(p.price)) : '—'} | ${p.availability === 'InStock' ? 'na zalihi' : p.availability ?? '—'} | ${SOURCE[p.dataSource] ?? p.dataSource} | ${p.url} |`)
      .join('\n')}`,
    `## Ton\n\n${a.tone.description}\n\n- Obraćanje: **${a.tone.address}**\n- Rječnik: ${a.tone.vocabulary.join(', ')}\n- Emoji: ${a.tone.emoji}`,
    `## Vizualni identitet\n\n- Primarna boja: \`${a.visual.primaryColor}\` (boja teme na webu: \`${(a.siteMeta.themeColor ?? '—').toUpperCase()}\`)\n- Tamna/svijetla: \`${a.visual.darkColor}\` / \`${a.visual.lightColor}\`\n- Sekundarne: ${a.visual.secondaryColors.map((c) => `\`${c}\``).join(', ')}\n- Tipografija: ${a.visual.typography}\n- Foto stil: ${a.visual.photoStyle}\n- Osobe: ${a.visual.people}\n- Prikaz proizvoda: ${a.visual.productDepiction}`,
    '## Činjenice i pretpostavke',
    factTable('Pozicioniranje', a.positioning),
    factTable('Publika', a.audience),
    factTable('Ton (dokazi)', a.tone.evidence),
    factTable('Vizual (dokazi)', a.visual.evidence),
    factTable('Teme sadržaja', a.contentThemes),
    ...a.productFacts.map((p) => factTable(`Proizvod: ${productName(a, p.productId)}`, p.facts)),
    a.factChecks.length
      ? `## Automatska provjera citata\n\nTvrdnje koje je model označio kao provjerene, a citat nije pronađen u izvoru, spuštene su na pretpostavku:\n\n${a.factChecks.map((n) => `- ${n.factId}: ${n.reason}`).join('\n')}`
      : '## Automatska provjera citata\n\nSvi citati provjerenih tvrdnji pronađeni su u izvorima.',
    `## Prilike\n\n${a.opportunities.map((o) => `- ${o}`).join('\n')}`,
    `## Izbjegavati\n\n${a.doNot.map((o) => `- ${o}`).join('\n')}`,
    `## Nedostupni izvori\n\n${a.unavailableSources.map((s) => `- ${s.source}: ${s.reason}`).join('\n') || '- nema'}`,
    `## Dohvaćeni izvori\n\n${a.sources.map((s) => `- ${s.ok ? '✅' : '⛔'} ${s.url} (${s.fetchedAt})`).join('\n')}`,
  ]
    .filter(Boolean)
    .join('\n\n')
}

const FORMAT: Record<string, string> = { carousel: 'Karusel', single: 'Slika', reel: 'Reel' }

export function planMarkdown(p: ContentPlan, a?: Pick<BrandAnalysis, 'products'>) {
  return [
    `# Plan sadržaja\n\n${p.strategy}`,
    ...p.posts.map((post, i) =>
      [
        `## Objava ${i + 1}: ${post.title}`,
        `- **Format:** ${FORMAT[post.format]}\n- **Cilj:** ${goalLine(post.goal, post.goalDetail)}\n- **Proizvod:** ${post.productIds.map((id) => productName(a, id)).join(', ')}\n- **Činjenice:** ${post.factIds.join(', ') || '—'}`,
        `**Koncept.** ${post.concept}`,
        `**Obrazloženje.** ${post.rationale}`,
        post.slides ? `**Slajdovi**\n\n${post.slides.map((s, j) => `${j + 1}. *(${s.kind})* **${s.headline}** ${s.body ?? ''}`).join('\n')}` : '',
        post.hero ? `**Tekst na slici:** ${post.hero.headline}${post.hero.subline ? ` / ${post.hero.subline}` : ''}` : '',
        post.reel
          ? `**Scene reela**\n\n${post.reel.scenes.map((s, j) => `${j + 1}. Natpis: „${s.overlay}”  \n   Prompt: ${s.prompt}`).join('\n')}\n\nZavršni kadar: ${post.reel.endcard.headline} / ${post.reel.endcard.cta}`
          : '',
        `**Prompt za scenu** (na engleskom, šalje se modelu): ${post.scenePrompt}`,
      ]
        .filter(Boolean)
        .join('\n\n'),
    ),
  ].join('\n\n')
}

type Feedback = { post_id: string; verdict: string; comment: string | null }

export function postsMarkdown(plan: ContentPlan, produced: ProduceOutput, qa?: QaOutput, feedback: Feedback[] = []) {
  return [
    '# Tri gotove objave',
    'Oznake u zagradama (npr. f9) upućuju na provjerene činjenice s izvorima u `analiza-brenda.md`.',
    ...produced.posts.map((post, i) => {
      const planned = plan.posts.find((p) => p.id === post.id)!
      const q = qa?.posts.find((x) => x.postId === post.id)
      const fb = [...feedback].reverse().find((f) => f.post_id === post.id)
      return [
        `## Objava ${i + 1} — ${FORMAT[post.format]}: ${post.title}`,
        `**Cilj:** ${goalLine(planned.goal, planned.goalDetail)}`,
        `**Zašto ovaj pristup:** ${planned.rationale}`,
        `**Datoteke:** ${post.files.map((f) => `\`${f.split('/').pop()}\``).join(', ')}`,
        `**Opis objave:**\n\n${post.caption}\n\n${post.hashtags.join(' ')}`,
        `**Alt tekst:** ${post.altText}`,
        `**Odluke tijekom izrade:**\n${post.decisions.map((d) => `- ${pretty(d)}`).join('\n')}`,
        q ? `**Provjera kvalitete:** ${q.passed ? '✅ prolazi' : '❌ ne prolazi'}, prosjek ${num(q.avgScore, 1)}/5` : '',
        fb ? `**Odluka urednika:** ${fb.verdict === 'approved' ? '✅ odobreno' : '❌ odbijeno'}${fb.comment ? ` — „${fb.comment}”` : ''}` : '',
      ]
        .filter(Boolean)
        .join('\n\n')
    }),
  ].join('\n\n')
}

export function qaMarkdown(qa: QaOutput) {
  return [
    `# Provjera kvalitete\n\nPravilo prolaza: prosjek najmanje 3,8 i nijedna ocjena ispod 3; ocjene su prosjek dvaju neovisnih AI recenzenata.\n\n**Ukupno:** ${qa.passed ? '✅ sve objave prolaze' : '❌ neke objave ne prolaze'} — ${qa.posts.map((p, i) => `Objava ${i + 1}: ${p.passed ? '✅' : '❌'} ${num(p.avgScore, 1)}/5`).join(' · ')}`,
    ...qa.posts.map((p, i) =>
      [
        `## Objava ${i + 1} — ${p.passed ? '✅ prolazi' : '❌ ne prolazi'} (${num(p.avgScore, 1)}/5)`,
        `| Kriterij | Ocjena |\n|---|---|\n${Object.entries(p.review.scores)
          .map(([k, v]) => `| ${SCORE[k] ?? k} | ${num(Number(v), 1)}/5 |`)
          .join('\n')}`,
        `| Provjera | Status | Detalj |\n|---|---|---|\n${p.checks.map((c) => `| ${esc(c.check)} | ${CHECK[c.status] ?? c.status} | ${esc(c.detail)} |`).join('\n')}`,
        p.review.suggestions.length ? `**Prijedlozi recenzenata:**\n${p.review.suggestions.map((s) => `- ${s}`).join('\n')}` : '',
      ]
        .filter(Boolean)
        .join('\n\n'),
    ),
  ].join('\n\n')
}
