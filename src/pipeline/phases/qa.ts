import path from 'node:path'
import { imageBlock, structured, textBlock, type Block } from '../../ai/anthropic'
import { config } from '../../config'
import { checkCaption } from '../../lib/rules'
import { prompt } from '../../prompts'
import { imageSize, toJpegForReview } from '../../render/compose'
import { CopyFactCheck, PostReview, type BrandAnalysis, type ContentPlan } from '../../schemas'

export function mergeReviews(reviews: PostReview[]): PostReview {
  if (reviews.length === 1) return reviews[0]
  const keys = Object.keys(reviews[0].scores) as (keyof PostReview['scores'])[]
  const scores = Object.fromEntries(keys.map((k) => [k, Math.round((reviews.reduce((s, r) => s + r.scores[k], 0) / reviews.length) * 2) / 2])) as PostReview['scores']
  const failsEverywhere = reviews.every((r) => r.issues.some((i) => i.severity === 'fail'))
  const issues = reviews.flatMap((r, n) => r.issues.map((i) => ({ severity: i.severity === 'fail' && !failsEverywhere ? ('warn' as const) : i.severity, detail: `[R${n + 1}] ${i.detail}` })))
  const suggestions = [...new Set(reviews.flatMap((r) => r.suggestions))]
  return { scores, issues, suggestions }
}
import { extractFrame, probe } from '../../video/ffmpeg'
import { brandSheet, factLine, verifiedFacts } from './plan'
import type { BriefOutput } from './brief'
import type { ProduceOutput } from './produce'
import type { PhaseDef } from '../types'

export interface QaCheck {
  check: string
  status: 'pass' | 'warn' | 'fail'
  detail: string
}

export interface QaPost {
  postId: string
  checks: QaCheck[]
  review: PostReview
  passed: boolean
  avgScore: number
}

export interface QaOutput {
  passed: boolean
  posts: QaPost[]
  factCheck: CopyFactCheck
  summary: string
}

export const qaPhase: PhaseDef = {
  id: 'qa',
  deps: ['produce'],
  summary: 'Deterministički provjerava dimenzije, opise, hashtagove, cijene i reference na činjenice; AI recenzent ocjenjuje vizuale i provjerava tvrdnje.',
  async run(ctx) {
    const briefOut = await ctx.output<BriefOutput>('brief')
    const analysis = await ctx.output<BrandAnalysis>('research')
    const plan = await ctx.output<ContentPlan>('plan')
    const produced = await ctx.output<ProduceOutput>('produce')
    const facts = verifiedFacts(analysis)
    const verifiedIds = new Set(facts.map((f) => f.id))
    const verifiedPrices = analysis.products.flatMap((p) => [p.price, p.priceHigh].filter((x): x is number => typeof x === 'number'))

    const slideTexts = plan.posts.map((p) => ({
      postId: p.id,
      onImage: [...(p.slides ?? []).map((s) => `${s.headline} — ${s.body ?? ''}`), p.hero?.headline, p.hero?.subline, ...(p.reel?.scenes.map((s) => s.overlay) ?? []), p.reel?.endcard.headline]
        .filter(Boolean)
        .join(' | '),
      caption: produced.posts.find((x) => x.id === p.id)?.caption ?? '',
    }))

    const factCheck = await structured(ctx.scope, {
      name: 'submit_fact_check',
      description: 'Predaj provjeru tvrdnji.',
      schema: CopyFactCheck,
      system: prompt('05-copy-factcheck'),
      content: [textBlock(`PROVJERENE ČINJENICE:\n${facts.map(factLine).join('\n')}\n\nTEKSTOVI OBJAVA:\n${JSON.stringify(slideTexts, null, 2)}`)],
      model: config.anthropic.reviewModel,
      maxTokens: 5000,
    })

    const posts: QaPost[] = []
    for (const post of produced.posts) {
      const checks: QaCheck[] = []
      const files = post.files.map((f) => ctx.dir(f))

      for (const f of files) {
        if (f.endsWith('.png')) {
          const { width, height } = await imageSize(f)
          const expected = post.format === 'reel' ? [1080, 1920] : [1080, 1350]
          const ok = width === expected[0] && height === expected[1]
          checks.push({ check: `Dimenzije ${path.basename(f)}`, status: ok ? 'pass' : 'fail', detail: `${width}×${height} (očekivano ${expected.join('×')})` })
        }
        if (f.endsWith('.mp4')) {
          const info = await probe(f)
          const okDim = info.width === 1080 && info.height === 1920
          const okDur = info.duration >= 5 && info.duration <= 90
          checks.push({ check: 'Reel format', status: okDim && okDur ? 'pass' : 'fail', detail: `${info.width}×${info.height}, ${info.duration.toFixed(1)} s, zvuk: ${info.hasAudio ? 'da' : 'ne'}` })
        }
      }

      for (const issue of checkCaption({ caption: post.caption, hashtags: post.hashtags, verifiedPrices }))
        checks.push({ check: 'Opis objave', status: issue.severity, detail: issue.detail })

      const badRefs = post.factIds.filter((id) => !verifiedIds.has(id))
      checks.push({ check: 'Reference na činjenice', status: badRefs.length ? 'fail' : 'pass', detail: badRefs.length ? `Neprovjerene: ${badRefs.join(', ')}` : `${post.factIds.length} provjerenih činjenica` })

      const unsupported = factCheck.claims.filter((c) => c.postId === post.id && c.verdict === 'unsupported')
      checks.push({
        check: 'Tvrdnje u tekstu',
        status: unsupported.length ? (unsupported.some((c) => /\d/.test(c.text)) ? 'fail' : 'warn') : 'pass',
        detail: unsupported.length ? unsupported.map((c) => `„${c.text}”`).join('; ') : 'Sve tvrdnje su podržane ili su mišljenje/poziv na akciju',
      })

      const images: Block[] = []
      if (post.format === 'reel') {
        const video = files.find((f) => f.endsWith('.mp4'))!
        const info = await probe(video)
        for (const t of [2, Math.min(10, info.duration / 2), info.duration - 1]) {
          const frame = ctx.dir('posts', post.id, 'rad', `qa-kadar-${t.toFixed(0)}.jpg`)
          await extractFrame(video, t, frame)
          images.push(textBlock(`Kadar reela na ${t.toFixed(1)} s:`), imageBlock(await toJpegForReview(frame, 540)))
        }
        if (post.cover) images.push(textBlock('Naslovnica reela:'), imageBlock(await toJpegForReview(ctx.dir(post.cover), 540)))
      } else {
        for (const [i, f] of files.filter((x) => x.endsWith('.png')).entries())
          images.push(textBlock(`Slika ${i + 1}:`), imageBlock(await toJpegForReview(f, post.files.length > 3 ? 560 : 900)))
      }
      const plannedPost = plan.posts.find((p) => p.id === post.id)!
      const product = analysis.products.find((p) => p.id === plannedPost.productIds[0])
      const reviewContent: Block[] = [
        textBlock(`PROFIL BRENDA:\n${brandSheet(analysis)}\n\nČINJENICE KOJE JE KOD VEĆ PROVJERIO NA STRANICAMA TRGOVINE (doslovni citat pronađen u izvoru):\n${facts.map(factLine).join('\n')}\n\nOBJAVA ${post.id} (${post.format}), cilj: ${plannedPost.goal} — ${plannedPost.goalDetail}\nKoncept: ${plannedPost.concept}\n\nOPIS:\n${post.caption}\n${post.hashtags.join(' ')}`),
        textBlock('Logo brenda (referenca):'),
        imageBlock(await toJpegForReview(ctx.dir(briefOut.assets.logo), 400)),
        ...(product?.packshot ? [textBlock('Stvarni packshot proizvoda (referenca):'), imageBlock(await toJpegForReview(ctx.dir(product.packshot), 500))] : []),
        ...images,
      ]
      const reviews = await Promise.all(
        Array.from({ length: config.qa.reviewers }, () =>
        structured(ctx.scope, {
          name: 'submit_review',
          description: 'Predaj recenziju objave.',
          schema: PostReview,
          system: prompt('05-qa-review'),
          content: reviewContent,
          model: config.anthropic.reviewModel,
          maxTokens: 2500,
        }),
        ),
      )
      const review = mergeReviews(reviews)
      if (reviews.length > 1) {
        const spread = Math.max(...(Object.keys(review.scores) as (keyof PostReview['scores'])[]).map((k) => Math.max(...reviews.map((r) => r.scores[k])) - Math.min(...reviews.map((r) => r.scores[k]))))
        checks.push({ check: 'Slaganje recenzenata', status: spread >= 2 ? 'warn' : 'pass', detail: `${reviews.length} nezavisne recenzije, najveća razlika u ocjeni ${spread}` })
      }
      for (const i of review.issues) checks.push({ check: 'AI recenzija', status: i.severity, detail: i.detail })

      const scores = Object.values(review.scores)
      const avgScore = Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10
      const passed = !checks.some((c) => c.status === 'fail') && Math.min(...scores) >= 3 && avgScore >= 3.8
      await ctx.log(`${post.id}: prosjek ${avgScore}/5, ${passed ? 'prolazi' : 'ne prolazi'}`)
      posts.push({ postId: post.id, checks, review, passed, avgScore })
    }

    const passed = posts.every((p) => p.passed)
    const summary = posts.map((p) => `${p.postId}: ${p.passed ? '✅' : '❌'} ${p.avgScore}/5`).join(' · ')
    return { passed, posts, factCheck, summary } satisfies QaOutput
  },
}
