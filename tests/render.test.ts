import os from 'node:os'
import path from 'node:path'
import sharp from 'sharp'
import { describe, expect, it } from 'vitest'
import { coverImg, imageSize, loadImg, renderPng } from '../src/render/compose'
import { keepUnits, stripEmoji } from '../src/render/h'
import * as T from '../src/render/templates'
import { borderWhiteness } from '../src/lib/packshot'

const theme: T.Theme = { primary: '#EB4F24', dark: '#151515', light: '#FFFFFF', onPrimary: '#FFFFFF' }

async function solid(width: number, height: number, color: string) {
  return sharp({ create: { width, height, channels: 3, background: color } }).png().toBuffer()
}

async function packshotLike() {
  const tub = await solid(300, 400, '#222222')
  return sharp({ create: { width: 600, height: 600, channels: 3, background: '#ffffff' } }).composite([{ input: tub, left: 150, top: 100 }]).png().toBuffer()
}

describe('tekst na slikama', () => {
  it('broj i jedinica ostaju zajedno', () => {
    expect(keepUnits('8 g proteina, 16 % i 24,95 €')).toBe('8 g proteina, 16 % i 24,95 €')
    expect(keepUnits('2 tjedna')).toBe('2 tjedna')
  })

  it('emoji se uklanja jer ga font nema', () => {
    expect(stripEmoji('Glatki ili krokant? 👀')).toBe('Glatki ili krokant?')
    expect(stripEmoji('Čšž ćđ 🫶🏽 ok')).toBe('Čšž ćđ ok')
  })
})

describe('odabir packshota', () => {
  it('čisti packshot ima bijeli rub, banner nema', async () => {
    expect(await borderWhiteness(await packshotLike())).toBeGreaterThan(0.9)
    expect(await borderWhiteness(await solid(600, 600, '#FF8C32'))).toBeLessThan(0.1)
  })
})

describe('predlošci objava', () => {
  it('svi predlošci se iscrtavaju u točnim Instagram dimenzijama, s hrvatskim znakovima', async () => {
    const logo = await loadImg(await solid(400, 100, '#111111'), { maxHeight: 200 })
    const packshot = await loadImg(await packshotLike(), { maxWidth: 900 })
    const bg = await coverImg(await solid(800, 1000, '#7a6a5a'), T.FEED.width, T.FEED.height)
    const story = await coverImg(await solid(720, 1280, '#7a6a5a'), T.STORY.width, T.STORY.height)
    const text = 'Čips, žlica, šećer, ćevap, đumbir: 8 g proteina'
    const cases = [
      [T.carouselCover({ bg, kicker: 'SAVJET', headline: text, swipe: 'Povucite za više', logo, index: 1, total: 7, theme }), T.FEED],
      [T.carouselContent({ number: 1, headline: text, body: text.repeat(2), logo, index: 2, total: 7, theme }), T.FEED],
      [T.carouselProduct({ headline: text, packshot, name: 'Proteinski čips', points: ['21 g proteina na 100 g', 'Veganski'], cta: 'Više na gymbeam.hr', logo, index: 7, total: 7, theme }), T.FEED],
      [T.singleHero({ bg, headline: text, subline: 'Bez dodanog šećera', logo, theme }), T.FEED],
      [T.singleWithCard({ bg, headline: text, packshot, name: 'Maslac od kikirikija', points: [], logo, theme }), T.FEED],
      [T.reelOverlay({ text, logo, theme }), T.STORY],
      [T.reelEndcard({ headline: 'Glatki ili krokant?', cta: 'Pišite u komentar', products: [{ packshot, name: 'Maslac od kikirikija' }], logo, theme }), T.STORY],
      [T.reelCover({ bg: story, title: text, logo, theme }), T.STORY],
    ] as const
    for (const [node, size] of cases) {
      const png = await renderPng(node, size.width, size.height)
      const meta = await sharp(png).metadata()
      expect([meta.width, meta.height]).toEqual([size.width, size.height])
    }
  }, 60_000)

  it('imageSize čita dimenzije datoteke', async () => {
    const file = path.join(os.tmpdir(), 'recept-test-size.png')
    await sharp(await solid(1080, 1350, '#ffffff')).toFile(file)
    expect(await imageSize(file)).toEqual({ width: 1080, height: 1350 })
  })
})
