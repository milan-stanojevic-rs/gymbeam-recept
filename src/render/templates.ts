import { arrow, div, img, type Img, type SNode } from './h'

export interface Theme {
  primary: string
  dark: string
  light: string
  onPrimary: string
}

export const FEED = { width: 1080, height: 1350 }
export const STORY = { width: 1080, height: 1920 }

const font = { fontFamily: 'Montserrat' }

function logoPill(logo: Img, height = 44): SNode {
  const scaled = { ...logo, width: Math.round((logo.width / logo.height) * height), height }
  return div({ backgroundColor: '#FFFFFF', borderRadius: 999, padding: '14px 26px', alignItems: 'center', boxShadow: '0 6px 24px rgba(0,0,0,0.18)' }, img(scaled))
}

function counter(index: number, total: number, dark = true) {
  return div(
    {
      ...font,
      fontSize: 26,
      fontWeight: 700,
      color: dark ? '#FFFFFF' : '#111111',
      backgroundColor: dark ? 'rgba(0,0,0,0.45)' : 'rgba(255,255,255,0.8)',
      borderRadius: 999,
      padding: '10px 22px',
    },
    `${index}/${total}`,
  )
}

function dots(index: number, total: number, theme: Theme) {
  return div(
    { gap: 10, alignItems: 'center' },
    Array.from({ length: total }, (_, i) =>
      div({ width: i + 1 === index ? 38 : 12, height: 12, borderRadius: 999, backgroundColor: i + 1 === index ? theme.primary : 'rgba(255,255,255,0.35)' }),
    ),
  )
}

export function carouselCover(p: { bg: Img; kicker: string; headline: string; swipe: string; logo: Img; index: number; total: number; theme: Theme }) {
  return div(
    { ...font, width: FEED.width, height: FEED.height, position: 'relative', backgroundColor: p.theme.dark },
    img(p.bg, { position: 'absolute', top: 0, left: 0, width: FEED.width, height: FEED.height, objectFit: 'cover' }),
    div({
      position: 'absolute',
      top: 0,
      left: 0,
      width: FEED.width,
      height: FEED.height,
      backgroundImage: 'linear-gradient(180deg, rgba(0,0,0,0.10) 0%, rgba(0,0,0,0.12) 40%, rgba(0,0,0,0.88) 100%)',
    }),
    div({ position: 'absolute', top: 56, left: 64, right: 64, justifyContent: 'space-between', alignItems: 'center' }, logoPill(p.logo), counter(p.index, p.total)),
    div(
      { position: 'absolute', left: 64, right: 64, bottom: 88, flexDirection: 'column', gap: 26 },
      div(
        { alignSelf: 'flex-start', backgroundColor: p.theme.primary, color: p.theme.onPrimary, fontSize: 28, fontWeight: 800, letterSpacing: 2, textTransform: 'uppercase', padding: '10px 22px', borderRadius: 12 },
        p.kicker,
      ),
      div({ color: '#FFFFFF', fontSize: 92, fontWeight: 900, lineHeight: 1.03, letterSpacing: -1 }, p.headline),
      div({ color: 'rgba(255,255,255,0.9)', fontSize: 32, fontWeight: 600, alignItems: 'center', gap: 14 }, p.swipe, arrow(p.theme.primary, 40)),
    ),
  )
}

export function carouselContent(p: { number: number; headline: string; body: string; logo: Img; index: number; total: number; theme: Theme }) {
  return div(
    { ...font, width: FEED.width, height: FEED.height, backgroundColor: p.theme.dark, padding: '72px 80px', flexDirection: 'column', justifyContent: 'space-between' },
    div(
      { justifyContent: 'space-between', alignItems: 'flex-start' },
      div({ color: p.theme.primary, fontSize: 150, fontWeight: 900, lineHeight: 1, letterSpacing: -4 }, String(p.number).padStart(2, '0')),
      counter(p.index, p.total),
    ),
    div(
      { flexDirection: 'column', gap: 34 },
      div({ color: '#FFFFFF', fontSize: 72, fontWeight: 800, lineHeight: 1.08, letterSpacing: -1 }, p.headline),
      div({ width: 120, height: 10, borderRadius: 999, backgroundColor: p.theme.primary }),
      div({ color: 'rgba(255,255,255,0.92)', fontSize: 44, fontWeight: 500, lineHeight: 1.36 }, p.body),
    ),
    div({ justifyContent: 'space-between', alignItems: 'center' }, logoPill(p.logo, 38), dots(p.index, p.total, p.theme)),
  )
}

export function productCard(p: { packshot: Img; name: string; points: string[]; theme: Theme; width: number; height: number; vertical?: boolean }) {
  const shotBox = p.vertical ? { w: p.width - 120, h: Math.round(p.height * 0.58) } : { w: Math.round(p.width * 0.46), h: p.height - 100 }
  const scale = Math.min(shotBox.w / p.packshot.width, shotBox.h / p.packshot.height)
  const shot = { ...p.packshot, width: Math.round(p.packshot.width * scale), height: Math.round(p.packshot.height * scale) }
  return div(
    {
      width: p.width,
      height: p.height,
      backgroundColor: '#FFFFFF',
      borderRadius: 40,
      padding: 50,
      gap: 36,
      flexDirection: p.vertical ? 'column' : 'row',
      alignItems: 'center',
      boxShadow: '0 30px 80px rgba(0,0,0,0.25)',
    },
    div({ width: shotBox.w, height: shotBox.h, alignItems: 'center', justifyContent: 'center' }, img(shot)),
    div(
      { flexDirection: 'column', gap: 18, flex: 1, justifyContent: 'center' },
      div({ ...font, fontSize: p.vertical ? 46 : 40, fontWeight: 800, color: '#111111', lineHeight: 1.12 }, p.name),
      ...p.points.slice(0, 3).map((pt) =>
        div(
          { ...font, gap: 14, alignItems: 'flex-start', fontSize: p.vertical ? 34 : 29, fontWeight: 600, color: '#333333', lineHeight: 1.3 },
          div({ width: 14, height: 14, marginTop: 12, borderRadius: 999, backgroundColor: p.theme.primary, flexShrink: 0 }),
          div({ flex: 1 }, pt),
        ),
      ),
    ),
  )
}

function ctaPill(text: string, theme: Theme, size = 32) {
  return div({ ...font, backgroundColor: theme.dark, color: '#FFFFFF', fontSize: size, fontWeight: 800, padding: '20px 34px', borderRadius: 999, alignItems: 'center', gap: 14 }, text, arrow(theme.primary, size))
}

export function carouselProduct(p: { headline: string; packshot: Img; name: string; points: string[]; cta: string; logo: Img; index: number; total: number; theme: Theme }) {
  return div(
    { ...font, width: FEED.width, height: FEED.height, backgroundColor: p.theme.primary, padding: '72px 64px', flexDirection: 'column', justifyContent: 'space-between' },
    div({ justifyContent: 'space-between', alignItems: 'center' }, logoPill(p.logo, 40), counter(p.index, p.total)),
    div({ color: p.theme.onPrimary, fontSize: 70, fontWeight: 900, lineHeight: 1.05, letterSpacing: -1 }, p.headline),
    productCard({ packshot: p.packshot, name: p.name, points: p.points, theme: p.theme, width: 952, height: 640 }),
    div({ justifyContent: 'flex-start' }, ctaPill(p.cta, p.theme)),
  )
}

export function singleHero(p: { bg: Img; headline: string; subline?: string; logo: Img; theme: Theme }) {
  return div(
    { ...font, width: FEED.width, height: FEED.height, position: 'relative', backgroundColor: p.theme.dark },
    img(p.bg, { position: 'absolute', top: 0, left: 0, width: FEED.width, height: FEED.height, objectFit: 'cover' }),
    div({
      position: 'absolute',
      left: 0,
      bottom: 0,
      width: FEED.width,
      height: 560,
      backgroundImage: 'linear-gradient(180deg, rgba(0,0,0,0) 0%, rgba(0,0,0,0.82) 100%)',
    }),
    div({ position: 'absolute', top: 56, left: 64 }, logoPill(p.logo)),
    div(
      { position: 'absolute', left: 64, right: 64, bottom: 80, flexDirection: 'column', gap: 18 },
      div({ width: 110, height: 10, borderRadius: 999, backgroundColor: p.theme.primary }),
      div({ color: '#FFFFFF', fontSize: 84, fontWeight: 900, lineHeight: 1.04, letterSpacing: -1 }, p.headline),
      p.subline ? div({ color: 'rgba(255,255,255,0.9)', fontSize: 36, fontWeight: 600, lineHeight: 1.3 }, p.subline) : null,
    ),
  )
}

export function singleWithCard(p: { bg: Img; headline: string; subline?: string; packshot: Img; name: string; points: string[]; logo: Img; theme: Theme }) {
  return div(
    { ...font, width: FEED.width, height: FEED.height, position: 'relative', backgroundColor: p.theme.dark },
    img(p.bg, { position: 'absolute', top: 0, left: 0, width: FEED.width, height: FEED.height, objectFit: 'cover' }),
    div({ position: 'absolute', top: 0, left: 0, width: FEED.width, height: FEED.height, backgroundColor: 'rgba(0,0,0,0.35)' }),
    div(
      { position: 'absolute', top: 0, left: 0, width: FEED.width, height: FEED.height, padding: '64px', flexDirection: 'column', justifyContent: 'space-between' },
      logoPill(p.logo),
      div(
        { flexDirection: 'column', gap: 18 },
        div({ color: '#FFFFFF', fontSize: 78, fontWeight: 900, lineHeight: 1.04, letterSpacing: -1 }, p.headline),
        p.subline ? div({ color: 'rgba(255,255,255,0.92)', fontSize: 34, fontWeight: 600, lineHeight: 1.3 }, p.subline) : null,
      ),
      productCard({ packshot: p.packshot, name: p.name, points: p.points, theme: p.theme, width: 952, height: 560 }),
    ),
  )
}

export function reelOverlay(p: { text: string; logo: Img; theme: Theme }) {
  return div(
    { ...font, width: STORY.width, height: STORY.height, flexDirection: 'column', justifyContent: 'space-between', alignItems: 'center', padding: '110px 70px 470px' },
    div({ alignSelf: 'flex-start' }, logoPill(p.logo, 40)),
    div(
      { backgroundColor: p.theme.primary, color: p.theme.onPrimary, fontSize: 66, fontWeight: 900, lineHeight: 1.12, padding: '22px 34px', borderRadius: 22, textAlign: 'center', maxWidth: 940, justifyContent: 'center' },
      p.text,
    ),
  )
}

function productRow(items: { packshot: Img; name: string }[], width: number, height: number) {
  const gap = 28
  const colW = Math.floor((width - 100 - gap * (items.length - 1)) / items.length)
  const shotH = height - 230
  return div(
    { width, height, backgroundColor: '#FFFFFF', borderRadius: 40, padding: 50, gap, alignItems: 'flex-end', justifyContent: 'center', boxShadow: '0 30px 80px rgba(0,0,0,0.25)' },
    items.map((it) => {
      const scale = Math.min(colW / it.packshot.width, shotH / it.packshot.height)
      const shot = { ...it.packshot, width: Math.round(it.packshot.width * scale), height: Math.round(it.packshot.height * scale) }
      return div(
        { width: colW, flexDirection: 'column', alignItems: 'center', gap: 22 },
        div({ height: shotH, alignItems: 'flex-end', justifyContent: 'center' }, img(shot)),
        div({ ...font, fontSize: 30, fontWeight: 800, color: '#111111', textAlign: 'center', lineHeight: 1.15, height: 76, justifyContent: 'center' }, it.name),
      )
    }),
  )
}

export function reelEndcard(p: { headline: string; cta: string; products: { packshot: Img; name: string; points?: string[] }[]; logo: Img; theme: Theme }) {
  const card =
    p.products.length === 1
      ? productCard({ packshot: p.products[0].packshot, name: p.products[0].name, points: p.products[0].points ?? [], theme: p.theme, width: 952, height: 900, vertical: true })
      : productRow(p.products, 952, 900)
  return div(
    { ...font, width: STORY.width, height: STORY.height, backgroundColor: p.theme.primary, flexDirection: 'column', alignItems: 'center', justifyContent: 'space-between', padding: '120px 64px 300px' },
    logoPill(p.logo, 52),
    div({ color: p.theme.onPrimary, fontSize: 86, fontWeight: 900, lineHeight: 1.05, textAlign: 'center', letterSpacing: -1 }, p.headline),
    card,
    ctaPill(p.cta, p.theme, 38),
  )
}

export function reelCover(p: { bg: Img; title: string; logo: Img; theme: Theme }) {
  return div(
    { ...font, width: STORY.width, height: STORY.height, position: 'relative', backgroundColor: p.theme.dark },
    img(p.bg, { position: 'absolute', top: 0, left: 0, width: STORY.width, height: STORY.height, objectFit: 'cover' }),
    div({ position: 'absolute', top: 0, left: 0, width: STORY.width, height: STORY.height, backgroundColor: 'rgba(0,0,0,0.38)' }),
    div({ position: 'absolute', top: 110, left: 70 }, logoPill(p.logo, 44)),
    div(
      { position: 'absolute', left: 70, right: 70, top: 700, flexDirection: 'column', gap: 26, alignItems: 'center' },
      div({ width: 120, height: 12, borderRadius: 999, backgroundColor: p.theme.primary }),
      div({ color: '#FFFFFF', fontSize: 96, fontWeight: 900, lineHeight: 1.04, textAlign: 'center', letterSpacing: -1 }, p.title),
    ),
  )
}
