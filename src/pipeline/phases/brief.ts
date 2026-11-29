import fs from 'node:fs/promises'
import path from 'node:path'
import sharp from 'sharp'
import { imageBlock, structured, textBlock } from '../../ai/anthropic'
import { config } from '../../config'
import { prompt } from '../../prompts'
import { BriefReview, type Brief } from '../../schemas'
import { ensureDir } from '../../storage'
import type { PhaseDef } from '../types'

export interface BriefOutput {
  brief: Brief
  assets: { logo: string; screenshots: string[]; references: string[] }
  review: BriefReview
}

const resolveInput = (p: string) => (path.isAbsolute(p) ? p : path.join(config.root, p))

async function copyImage(src: string, dest: string, maxWidth: number) {
  await ensureDir(path.dirname(dest))
  await sharp(resolveInput(src)).rotate().resize({ width: maxWidth, withoutEnlargement: true }).png().toFile(dest)
}

export const briefPhase: PhaseDef = {
  id: 'brief',
  deps: [],
  summary: 'Validira brif, kopira ulazne reference (logo, snimke Instagrama) i provjerava nedostaju li informacije.',
  async run(ctx) {
    const { brief } = ctx
    const assetsDir = ctx.dir('assets')
    const missing: string[] = []
    for (const p of [brief.assets.logo, ...brief.assets.instagramScreenshots, ...brief.assets.references])
      await fs.access(resolveInput(p)).catch(() => missing.push(p))
    if (missing.length) throw new Error(`Nedostaju ulazne datoteke: ${missing.join(', ')}`)

    const logo = path.join(assetsDir, 'logo.png')
    await ensureDir(assetsDir)
    await sharp(resolveInput(brief.assets.logo), { density: 300 }).resize({ height: 400, withoutEnlargement: true }).png().toFile(logo)

    const screenshots: string[] = []
    for (const [i, s] of brief.assets.instagramScreenshots.entries()) {
      const dest = path.join(assetsDir, `instagram-${String(i + 1).padStart(2, '0')}.png`)
      await copyImage(s, dest, 1400)
      screenshots.push(dest)
    }
    const references: string[] = []
    for (const [i, s] of brief.assets.references.entries()) {
      const dest = path.join(assetsDir, `referenca-${String(i + 1).padStart(2, '0')}.png`)
      await copyImage(s, dest, 1400)
      references.push(dest)
    }
    await ctx.log(`Kopirano: logo, ${screenshots.length} snimki Instagrama, ${references.length} referenci.`)

    const review = await structured(ctx.scope, {
      name: 'submit_brief_review',
      description: 'Predaj pregled brifa.',
      schema: BriefReview,
      system: prompt('01-brief-review'),
      content: [
        textBlock(`BRIF:\n${JSON.stringify(brief, null, 2)}\n\nBroj snimki Instagram profila: ${screenshots.length}`),
        ...(await Promise.all(screenshots.slice(0, 3).map(async (s) => imageBlock(await sharp(s).resize({ width: 700 }).jpeg().toBuffer())))),
      ],
      maxTokens: 1500,
    })
    if (review.gaps.length) await ctx.log(`Uočene praznine u brifu: ${review.gaps.join(' | ')}`)

    const rel = (p: string) => path.relative(ctx.dir(), p)
    return { brief, assets: { logo: rel(logo), screenshots: screenshots.map(rel), references: references.map(rel) }, review } satisfies BriefOutput
  },
}
