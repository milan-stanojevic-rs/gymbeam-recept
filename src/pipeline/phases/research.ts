import fs from 'node:fs/promises'
import path from 'node:path'
import sharp from 'sharp'
import { z } from 'zod'
import { agent, imageBlock, structured, textBlock, type AgentTool } from '../../ai/anthropic'
import { prompt } from '../../prompts'
import { BrandAnalysisLLM, PackshotChoice, type BrandAnalysis, type VerifiedProduct } from '../../schemas'
import { slugify } from '../../lib/text'
import { allFacts, verifyFacts } from '../../lib/facts'
import { cleanPackshot, scoreCandidates } from '../../lib/packshot'
import { config } from '../../config'
import { ensureDir, relToData } from '../../storage'
import { SourceStore } from '../../tools/web'
import type { BriefOutput } from './brief'
import type { PhaseDef } from '../types'

const HEX = /^#[0-9a-f]{6}$/i

async function fetchImage(url: string) {
  const res = await fetch(url, { signal: AbortSignal.timeout(30_000) })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return Buffer.from(await res.arrayBuffer())
}

export const researchPhase: PhaseDef = {
  id: 'research',
  deps: ['brief'],
  summary: 'Deterministički dohvaća stranice i strukturirane podatke proizvoda, zatim agent analizira brend; svaka tvrdnja se provjerava citatom.',
  async run(ctx) {
    const briefOut = await ctx.output<BriefOutput>('brief')
    const { brief } = ctx
    const host = new URL(brief.website).hostname.replace(/^www\./, '')
    const store = new SourceStore(ctx.dir('sources'), [host, ...brief.allowedDomains])

    const home = await store.fetch(brief.website)
    await ctx.log(`Početna stranica: ${home.ok ? 'dohvaćena' : `nedostupna (${home.error})`}`)

    const products: VerifiedProduct[] = []
    await fs.rm(ctx.dir('assets', 'products'), { recursive: true, force: true })
    for (const item of brief.products) {
      const { page, product } = await store.product(item.url)
      const id = slugify(product?.name || new URL(item.url).pathname.split('/').pop()?.replace('.html', '') || `proizvod-${products.length + 1}`)
      const vp: VerifiedProduct = {
        id,
        url: item.url,
        name: product?.name || id,
        brand: product?.brand,
        price: product?.price,
        priceHigh: product?.highPrice,
        currency: product?.currency,
        availability: product?.availability,
        ratingValue: product?.ratingValue,
        reviewCount: product?.reviewCount,
        description: product?.description,
        imageUrl: product?.image,
        dataSource: product ? product.source : 'unavailable',
      }
      const dest = ctx.dir('assets', 'products', `${id}.png`)
      await ensureDir(path.dirname(dest))
      if (item.packshot) {
        await cleanPackshot(await fs.readFile(path.isAbsolute(item.packshot) ? item.packshot : path.join(config.root, item.packshot)), dest)
        vp.packshot = path.relative(ctx.dir(), dest)
        await ctx.log(`${id}: packshot iz brifa (ručno zadan)`)
      } else if (product?.images.length) {
        const candidates = product.images.map((u) => new URL(u, item.url).toString())
        const scored = await scoreCandidates(candidates, fetchImage)
        const clean = scored.filter((c) => c.score >= 0.5).slice(0, 6)
        const pool = clean.length ? clean : scored.slice(0, 3)
        const official = scored.find((c) => c.url === new URL(product.image ?? candidates[0], item.url).toString())
        let chosen = pool.length === 1 ? pool[0] : undefined
        if (!chosen && pool.length) {
          const thumb = async (b: Buffer) => imageBlock(await sharp(b).flatten({ background: '#ffffff' }).resize({ width: 360, height: 360, fit: 'inside' }).jpeg().toBuffer())
          const choice = await structured(ctx.scope, {
            name: 'submit_packshot',
            description: 'Odaberi packshot proizvoda.',
            schema: PackshotChoice,
            system: prompt('02-packshot-choice'),
            content: [
              textBlock(`Proizvod: ${product.name}\nURL: ${item.url}`),
              ...(official ? [textBlock('Glavna slika sa stranice proizvoda (može biti promotivna):'), await thumb(official.buf)] : []),
              ...(await Promise.all(pool.map(async (c, i) => [textBlock(`Kandidat ${i + 1}:`), await thumb(c.buf)]))).flat(),
            ],
            validate: (c) => (c.index < 0 || c.index > pool.length ? [`index mora biti 0–${pool.length}`] : []),
            maxTokens: 600,
          })
          chosen = choice.index > 0 ? pool[choice.index - 1] : undefined
          await ctx.log(`${id}: AI odabir packshota → ${choice.index > 0 ? `kandidat ${choice.index}` : 'nijedan'} (${choice.reason})`)
        }
        if (chosen) {
          await cleanPackshot(chosen.buf, dest)
          vp.packshot = path.relative(ctx.dir(), dest)
          vp.packshotScore = Math.round(chosen.score * 100) / 100
          vp.imageUrl = chosen.url
          await ctx.log(`${id}: packshot ${chosen.url.split('/').pop()} (bijela pozadina ${Math.round(chosen.score * 100)} %, kandidata ${scored.length})`)
          if (chosen.score < 0.5) await ctx.log(`${id}: UPOZORENJE — packshot nema čistu bijelu pozadinu; preporuka je zadati "packshot" u brifu.`)
        } else await ctx.log(`${id}: UPOZORENJE — packshot nije pronađen; zadaj "packshot" u brifu.`)
      }
      products.push(vp)
      await ctx.log(`Proizvod ${vp.name}: ${page.ok ? `podaci iz ${vp.dataSource}` : `stranica nedostupna (${page.error})`}${vp.price ? `, cijena ${vp.price} ${vp.currency ?? ''}` : ''}${vp.packshot ? ', packshot ✓' : ''}`)
    }

    const screenshotFiles = briefOut.assets.screenshots.map((s) => ctx.dir(s))
    const screenshotNames = screenshotFiles.map((f) => path.basename(f))
    const screenshotBlocks = []
    for (const f of screenshotFiles) {
      screenshotBlocks.push(textBlock(`screenshot:${path.basename(f)}`))
      screenshotBlocks.push(imageBlock(await sharp(f).resize({ width: 1000, withoutEnlargement: true }).jpeg({ quality: 85 }).toBuffer()))
    }

    let fetches = 0
    const fetchTool: AgentTool<{ url: string }> = {
      name: 'fetch_page',
      description: `Dohvaća javnu stranicu s dopuštene domene (${host}) i vraća meta podatke, poveznice i tekst. Koristi za činjenice, ton i ponudu.`,
      schema: z.object({ url: z.string().url() }),
      async run({ url }) {
        if (++fetches > 10) return 'Dosegnut je limit od 10 dohvata. Predaj analizu s onim što imaš.'
        await ctx.log(`Agent dohvaća: ${url}`)
        return store.describe(url)
      },
    }

    const productIds = products.map((p) => p.id)
    const analysis = await agent(ctx.scope, {
      system: prompt('02-research', { brand: brief.brand, website: brief.website, instagram: brief.instagram, market: brief.market }),
      content: [
        textBlock(
          [
            `BRIF:\n${JSON.stringify({ ...brief, assets: undefined }, null, 2)}`,
            `STRUKTURIRANI PODACI PROIZVODA (dohvaćeni kodom, ne mijenjaj ih):\n${JSON.stringify(products.map(({ description, ...p }) => p), null, 2)}`,
            `VEĆ DOHVAĆENE STRANICE: ${store.all().map((p) => `${p.url} (${p.ok ? 'ok' : p.error})`).join(', ')}`,
            `SNIMKE INSTAGRAM PROFILA ${brief.instagram} (${screenshotNames.length}): slijede ispod, svaka s oznakom.`,
          ].join('\n\n'),
        ),
        ...screenshotBlocks,
      ],
      tools: [fetchTool],
      submit: {
        name: 'submit_analysis',
        description: 'Predaj konačnu analizu brenda.',
        schema: BrandAnalysisLLM,
        validate: (a) => {
          const errors: string[] = []
          const ids = allFacts(a).map((f) => f.id)
          const dup = ids.filter((id, i) => ids.indexOf(id) !== i)
          if (dup.length) errors.push(`Ponovljeni ID-jevi činjenica: ${[...new Set(dup)].join(', ')}`)
          for (const c of [a.visual.primaryColor, a.visual.darkColor, a.visual.lightColor, ...a.visual.secondaryColors])
            if (!HEX.test(c)) errors.push(`Boja "${c}" nije u formatu #RRGGBB`)
          for (const p of a.productFacts) if (!productIds.includes(p.productId)) errors.push(`Nepoznat productId ${p.productId}; koristi: ${productIds.join(', ')}`)
          for (const f of allFacts(a)) if (f.status === 'verified' && f.sources.length === 0) errors.push(`Činjenica ${f.id} je "verified" bez izvora`)
          return errors
        },
      },
      maxSteps: 12,
    })

    const factChecks = verifyFacts(analysis, (url) => store.get(url)?.text || undefined, screenshotNames)
    if (factChecks.length) await ctx.log(`Provjera citata: ${factChecks.length} tvrdnji spušteno na "pretpostavka".`)

    const o = brief.brandOverrides
    if (o.primaryColor) analysis.visual.primaryColor = o.primaryColor
    if (o.darkColor) analysis.visual.darkColor = o.darkColor
    if (o.lightColor) analysis.visual.lightColor = o.lightColor

    const result: BrandAnalysis = {
      ...analysis,
      products,
      siteMeta: { url: brief.website, title: home.meta.title, description: home.meta.description, themeColor: home.meta.themeColor },
      factChecks,
      sources: store.all().map((p) => ({ url: p.url, title: p.meta.title, fetchedAt: p.fetchedAt, file: relToData(p.file), ok: p.ok, status: p.status })),
    }
    await fs.writeFile(ctx.dir('sources', 'README.txt'), 'Tekst svake dohvaćene stranice spremljen je ovdje radi provjere citata.\n')
    return result
  },
}
