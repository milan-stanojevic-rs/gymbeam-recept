import fs from 'node:fs/promises'
import path from 'node:path'
import sharp from 'sharp'
import { imageBlock, structured, textBlock } from '../../ai/anthropic'
import { generateImage, generateVideo } from '../../ai/google'
import { config } from '../../config'
import { prompt } from '../../prompts'
import { coverImg, loadImg, renderPng } from '../../render/compose'
import type { Img } from '../../render/h'
import * as T from '../../render/templates'
import { Captions, FidelityCheck, type BrandAnalysis, type ContentPlan, type PlannedPost, type VerifiedProduct } from '../../schemas'
import { clipWithOverlay, concat, extractFrame, kenBurns, probe, stillClip } from '../../video/ffmpeg'
import { BudgetExceededError } from '../../ai/scope'
import { brandSheet, factLine, verifiedFacts } from './plan'
import type { BriefOutput } from './brief'
import type { PhaseContext, PhaseDef } from '../types'

export interface ProducedPost {
  id: PlannedPost['id']
  format: PlannedPost['format']
  title: string
  goal: string
  files: string[]
  cover?: string
  caption: string
  hashtags: string[]
  altText: string
  factIds: string[]
  decisions: string[]
}

export interface ProduceOutput {
  theme: T.Theme
  posts: ProducedPost[]
}

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

export function themeFrom(a: BrandAnalysis): T.Theme {
  const primary = a.visual.primaryColor
  const whiteContrast = 1.05 / (luminance(primary) + 0.05)
  return { primary, dark: a.visual.darkColor, light: a.visual.lightColor, onPrimary: whiteContrast >= 2.6 ? '#FFFFFF' : '#111111' }
}

export const shortName = (name: string) => name.replace(/\s*[–-]\s*GymBeam\s*$/i, '').trim()

const splitPoints = (s?: string) =>
  (s ?? '')
    .split(/\s*[•\n;]\s*/)
    .map((x) => x.trim())
    .filter(Boolean)

interface Kit {
  ctx: PhaseContext
  analysis: BrandAnalysis
  theme: T.Theme
  logo: Img
  styleSuffix: string
  host: string
  swipe: string
  product: (id: string) => VerifiedProduct & { packshotFile: string }
}

async function packshotImg(file: string, maxW = 900) {
  return loadImg(file, { maxWidth: maxW, maxHeight: maxW })
}

async function sceneImage(kit: Kit, post: PlannedPost, extra: string, aspect: '4:5' | '9:16', name: string, variant = 0) {
  const out = kit.ctx.dir('posts', post.id, name)
  const p = `${post.scenePrompt}\n\n${extra}\n\n${kit.styleSuffix}`
  const res = await generateImage(kit.ctx.scope, { prompt: p, aspectRatio: aspect, outPath: out, variant })
  await kit.ctx.log(`${post.id}: scena "${name}" ${res.cached ? '(iz keša)' : 'generirana'}`)
  return out
}

async function heroScene(kit: Kit, post: PlannedPost, product: VerifiedProduct & { packshotFile: string }, name: string, decisions: string[]) {
  const packshotBuf = await fs.readFile(product.packshotFile)
  for (let attempt = 0; attempt < 2; attempt++) {
    const file = kit.ctx.dir('posts', post.id, `${name}-pokusaj-${attempt + 1}.png`)
    const gen = await generateImage(kit.ctx.scope, {
      prompt: `${prompt('04-hero-product', { scene: post.scenePrompt, product: product.name })}\n\n${kit.styleSuffix}`,
      aspectRatio: '4:5',
      references: [{ data: packshotBuf, mimeType: 'image/png' }],
      outPath: file,
      variant: attempt,
    })
    const check = await structured(kit.ctx.scope, {
      name: 'submit_fidelity',
      description: 'Predaj ocjenu vjernosti proizvoda.',
      schema: FidelityCheck,
      system: prompt('04-fidelity-check'),
      content: [
        textBlock('REFERENCA (stvarni packshot):'),
        imageBlock(await sharp(packshotBuf).resize({ width: 700, withoutEnlargement: true }).jpeg().toBuffer()),
        textBlock('GENERIRANA SLIKA:'),
        imageBlock(await sharp(gen.path).resize({ width: 900 }).jpeg().toBuffer()),
      ],
      model: config.anthropic.reviewModel,
      maxTokens: 1200,
    })
    const pass = check.productIdentical && check.labelReadable && check.score >= 4
    decisions.push(`${name}, pokušaj ${attempt + 1}: vjernost proizvoda ${check.score}/5, ${pass ? 'prihvaćeno' : `odbijeno (${check.issues.join('; ') || 'pakiranje se razlikuje'})`}.`)
    await kit.ctx.log(`${post.id}: ${name} — vjernost proizvoda ${check.score}/5 → ${pass ? 'OK' : 'ponovno'}`)
    if (pass) return gen.path
  }
  return null
}

async function produceCarousel(kit: Kit, post: PlannedPost, dir: string) {
  const slides = post.slides ?? []
  const total = slides.length
  const product = kit.product(post.productIds[0])
  const decisions: string[] = []
  let bgFile = await heroScene(kit, post, product, 'naslovnica', decisions)
  if (!bgFile) {
    decisions.push('Rezervni put za naslovnicu: scena bez proizvoda; pakiranje se pojavljuje kao stvarni packshot na zadnjem slajdu.')
    bgFile = await sceneImage(kit, post, prompt('04-scene-nopack'), '4:5', 'scena-bez-proizvoda.png')
  }
  const bg = await coverImg(bgFile, T.FEED.width, T.FEED.height)
  const packshot = await packshotImg(product.packshotFile)
  const files: string[] = []
  let contentNo = 0
  for (const [i, s] of slides.entries()) {
    const index = i + 1
    let node
    if (s.kind === 'cover') node = T.carouselCover({ bg, kicker: s.body || post.title, headline: s.headline, swipe: kit.swipe, logo: kit.logo, index, total, theme: kit.theme })
    else if (s.kind === 'product')
      node = T.carouselProduct({ headline: s.headline, packshot, name: shortName(product.name), points: splitPoints(s.body), cta: `Više na ${kit.host}`, logo: kit.logo, index, total, theme: kit.theme })
    else node = T.carouselContent({ number: ++contentNo, headline: s.headline, body: s.body ?? '', logo: kit.logo, index, total, theme: kit.theme })
    const out = path.join(dir, `slajd-${String(index).padStart(2, '0')}.png`)
    await renderPng(node, T.FEED.width, T.FEED.height, out)
    files.push(out)
  }
  decisions.push(`Zadnji slajd koristi stvarni packshot sa ${product.url}; tekst, logo i brojke slaže kod (bez AI grešaka u slovima).`)
  return { files, decisions }
}

async function produceSingle(kit: Kit, post: PlannedPost, dir: string) {
  const product = kit.product(post.productIds[0])
  const decisions: string[] = []
  const out = path.join(dir, 'objava.png')
  const hero = post.hero ?? { headline: post.title }
  const heroFile = await heroScene(kit, post, product, 'scena', decisions)
  if (heroFile) {
    const bg = await coverImg(heroFile, T.FEED.width, T.FEED.height)
    await renderPng(T.singleHero({ bg, headline: hero.headline, subline: hero.subline, logo: kit.logo, theme: kit.theme }), T.FEED.width, T.FEED.height, out)
    return { files: [out], decisions }
  }
  decisions.push('Rezervni put: scena bez proizvoda + stvarni packshot u kartici (etiketa 100 % točna).')
  const bgFile = await sceneImage(kit, post, prompt('04-scene-nopack'), '4:5', 'scena-bez-proizvoda.png')
  const bg = await coverImg(bgFile, T.FEED.width, T.FEED.height)
  const points = (kit.analysis.productFacts.find((p) => p.productId === product.id)?.facts ?? [])
    .filter((f) => f.status === 'verified' && f.claim.length <= 60)
    .slice(0, 2)
    .map((f) => f.claim)
  await renderPng(
    T.singleWithCard({ bg, headline: hero.headline, subline: hero.subline, packshot: await packshotImg(product.packshotFile), name: shortName(product.name), points, logo: kit.logo, theme: kit.theme }),
    T.FEED.width,
    T.FEED.height,
    out,
  )
  return { files: [out], decisions }
}

async function produceReel(kit: Kit, post: PlannedPost, dir: string) {
  const reel = post.reel!
  const work = kit.ctx.dir('posts', post.id, 'rad')
  const segments: string[] = []
  const rawClips: string[] = []
  const style = prompt('04-video-style', { photoStyle: kit.analysis.visual.photoStyle })
  let useVideoModel = config.reel.mode !== 'stills'
  let fallbackReason = config.reel.mode === 'stills' ? 'VIDEO_MODE=stills' : ''
  for (const [i, scene] of reel.scenes.slice(0, config.reel.maxScenes).entries()) {
    const raw = path.join(work, `klip-${i + 1}.mp4`)
    if (useVideoModel) {
      try {
        const res = await generateVideo(kit.ctx.scope, {
          prompt: `${scene.prompt}\n\n${style}`,
          negativePrompt: 'text, captions, subtitles, logos, watermark, brand names, product packaging, labels, distorted hands, extra fingers',
          outPath: raw,
        })
        await kit.ctx.log(`${post.id}: video scena ${i + 1} ${res.cached ? '(iz keša)' : 'generirana'}`)
      } catch (e) {
        if (e instanceof BudgetExceededError) throw e
        useVideoModel = false
        fallbackReason = (e as Error).message.slice(0, 200)
        await kit.ctx.log(`${post.id}: video model nedostupan (${fallbackReason}) → rezervni put: animirane fotografije`)
      }
    }
    if (!useVideoModel) {
      const still = path.join(work, `kadar-${i + 1}.png`)
      const res = await generateImage(kit.ctx.scope, {
        prompt: `Vertical 9:16 photo, a single frame from this shot: ${scene.prompt}\n\n${prompt('04-scene-nopack')}\n\n${kit.styleSuffix}`,
        aspectRatio: '9:16',
        outPath: still,
      })
      await kit.ctx.log(`${post.id}: kadar ${i + 1} ${res.cached ? '(iz keša)' : 'generiran'} → animacija`)
      await kenBurns(still, config.reel.clipSeconds - 2, raw, i)
    }
    rawClips.push(raw)
    const overlay = path.join(work, `overlay-${i + 1}.png`)
    await renderPng(T.reelOverlay({ text: scene.overlay, logo: kit.logo, theme: kit.theme }), T.STORY.width, T.STORY.height, overlay)
    const seg = path.join(work, `segment-${i + 1}.mp4`)
    await clipWithOverlay(raw, overlay, seg)
    segments.push(seg)
  }

  const endcardPng = path.join(dir, 'zavrsni-kadar.png')
  await renderPng(
    T.reelEndcard({
      headline: reel.endcard.headline,
      cta: reel.endcard.cta,
      products: await Promise.all(
        post.productIds.slice(0, 3).map(async (pid) => {
          const p = kit.product(pid)
          return { packshot: await packshotImg(p.packshotFile, 900), name: shortName(p.name) }
        }),
      ),
      logo: kit.logo,
      theme: kit.theme,
    }),
    T.STORY.width,
    T.STORY.height,
    endcardPng,
  )
  const endSeg = path.join(work, 'segment-kraj.mp4')
  await stillClip(endcardPng, config.reel.endcardSeconds, endSeg)
  segments.push(endSeg)

  const video = path.join(dir, 'reel.mp4')
  await concat(segments, video)
  const info = await probe(video)
  await kit.ctx.log(`${post.id}: reel ${info.width}x${info.height}, ${info.duration.toFixed(1)} s`)

  const frame = path.join(work, 'kadar-naslovnica.jpg')
  await extractFrame(rawClips[0], 1.5, frame)
  const cover = path.join(dir, 'naslovnica.png')
  await renderPng(T.reelCover({ bg: await coverImg(frame, T.STORY.width, T.STORY.height), title: reel.coverTitle, logo: kit.logo, theme: kit.theme }), T.STORY.width, T.STORY.height, cover)

  return {
    files: [video, cover, endcardPng],
    cover,
    decisions: [
      useVideoModel
        ? `Video scene generirane modelom ${config.media.provider === 'fal' ? config.fal.videoModel : config.google.videoModel} (${config.media.provider}), bez pakiranja i teksta (negativni prompt), jer video modeli izobličuju etikete; proizvod se pojavljuje samo u završnom kadru kao stvarni packshot.`
        : `Video model nije bio dostupan (${fallbackReason}); scene su generirane kao fotografije i animirane (zoom/pan) FFmpegom. Zvuk je tih: glazba se dodaje u Instagram aplikaciji iz licencirane knjižnice pri objavi.`,
      'Scene izbjegavaju lica iste osobe kroz kadrove (detalji, ruke, POV) kako bi identitet ostao dosljedan.',
    ],
  }
}

export const producePhase: PhaseDef = {
  id: 'produce',
  deps: ['plan'],
  summary: 'Generira scene (Gemini) i video (Veo), a tekst, logo i stvarni packshot slaže kodom; piše opise objava.',
  async run(ctx) {
    const briefOut = await ctx.output<BriefOutput>('brief')
    const analysis = await ctx.output<BrandAnalysis>('research')
    const plan = await ctx.output<ContentPlan>('plan')
    const theme = themeFrom(analysis)
    const facts = verifiedFacts(analysis)
    const host = new URL(ctx.brief.website).hostname.replace(/^www\./, '')

    const kit: Kit = {
      ctx,
      analysis,
      theme,
      host,
      swipe: analysis.tone.address === 'ti' ? 'Povuci za više' : 'Povucite za više',
      logo: await loadImg(ctx.dir(briefOut.assets.logo), { maxHeight: 200 }),
      styleSuffix: prompt('04-scene-style', {
        photoStyle: analysis.visual.photoStyle,
        people: analysis.visual.people,
        primary: analysis.visual.primaryColor,
        dark: analysis.visual.darkColor,
        feedback: ctx.feedback ? `Editor notes to respect: ${ctx.feedback}` : '',
      }),
      product: (id) => {
        const p = analysis.products.find((x) => x.id === id)
        if (!p) throw new Error(`Proizvod ${id} ne postoji u analizi`)
        if (!p.packshot) throw new Error(`Proizvod ${p.name} nema packshot; dodaj sliku proizvoda ili drugi URL proizvoda u brif`)
        return { ...p, packshotFile: ctx.dir(p.packshot) }
      },
    }

    const captions = await structured(ctx.scope, {
      name: 'submit_captions',
      description: 'Predaj opise za tri objave.',
      schema: Captions,
      system: prompt('04-captions', { address: analysis.tone.address }),
      content: [
        textBlock(
          [
            `PROFIL BRENDA:\n${brandSheet(analysis)}`,
            ctx.brief.tone ? `ŽELJENI TON (naručitelj): ${ctx.brief.tone}` : '',
            `PROVJERENE ČINJENICE:\n${facts.map(factLine).join('\n')}`,
            `PLAN OBJAVA:\n${JSON.stringify(plan.posts.map(({ scenePrompt, ...p }) => p), null, 2)}`,
            `PROIZVODI:\n${analysis.products.map((p) => `${p.id}: ${p.name} (${p.url})`).join('\n')}`,
            ctx.feedback ? `KOMENTAR UREDNIKA (obavezno uvaži):\n${ctx.feedback}` : '',
          ]
            .filter(Boolean)
            .join('\n\n'),
        ),
      ],
      validate: (c) => {
        const ids = new Set(facts.map((f) => f.id))
        return c.posts.flatMap((p) => p.factIds.filter((id) => !ids.has(id)).map((id) => `${p.postId}: factId ${id} nije provjeren`))
      },
      maxTokens: 6000,
    })

    const posts: ProducedPost[] = []
    for (const post of plan.posts) {
      const dir = ctx.dir('posts', post.id, 'final')
      await fs.rm(dir, { recursive: true, force: true })
      await fs.mkdir(dir, { recursive: true })
      await ctx.log(`${post.id}: izrada (${post.format})`)
      const result =
        post.format === 'carousel' ? await produceCarousel(kit, post, dir) : post.format === 'single' ? await produceSingle(kit, post, dir) : await produceReel(kit, post, dir)
      const cap = captions.posts.find((c) => c.postId === post.id)!
      const capText = `${cap.caption}\n\n${cap.hashtags.join(' ')}`
      await fs.writeFile(path.join(dir, 'opis.txt'), capText)
      posts.push({
        id: post.id,
        format: post.format,
        title: post.title,
        goal: post.goal,
        files: result.files.map((f) => path.relative(ctx.dir(), f)),
        cover: 'cover' in result && result.cover ? path.relative(ctx.dir(), result.cover as string) : undefined,
        caption: cap.caption,
        hashtags: cap.hashtags,
        altText: cap.altText,
        factIds: [...new Set([...post.factIds, ...cap.factIds])],
        decisions: result.decisions,
      })
    }
    return { theme, posts } satisfies ProduceOutput
  },
}
