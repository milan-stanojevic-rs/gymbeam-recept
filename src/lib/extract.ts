import { decodeEntities } from './text'

export interface PageMeta {
  title?: string
  description?: string
  themeColor?: string
  ogImage?: string
  ogTitle?: string
  canonical?: string
}

export interface ProductData {
  url: string
  name: string
  brand?: string
  sku?: string
  description?: string
  image?: string
  price?: number
  highPrice?: number
  currency?: string
  availability?: string
  images: string[]
  ratingValue?: number
  reviewCount?: number
  source: 'json-ld' | 'meta'
}

function attr(tag: string, name: string) {
  const m = tag.match(new RegExp(`${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, 'i'))
  return m ? decodeEntities(m[2] ?? m[3] ?? '') : undefined
}

function metaTags(html: string) {
  const out: Record<string, string> = {}
  for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
    const key = (attr(tag, 'property') ?? attr(tag, 'name') ?? attr(tag, 'itemprop'))?.toLowerCase()
    const content = attr(tag, 'content')
    if (key && content !== undefined && !(key in out)) out[key] = content.trim()
  }
  return out
}

export function extractMeta(html: string): PageMeta {
  const meta = metaTags(html)
  const title = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]
  const canonicalTag = html.match(/<link\b[^>]*rel=["']canonical["'][^>]*>/i)?.[0]
  return {
    title: title ? decodeEntities(title).trim() : undefined,
    description: meta['description'] ?? meta['og:description'],
    themeColor: meta['theme-color'] ?? meta['msapplication-tilecolor'],
    ogImage: meta['og:image'],
    ogTitle: meta['og:title'],
    canonical: canonicalTag ? attr(canonicalTag, 'href') : undefined,
  }
}

export function extractJsonLd(html: string): unknown[] {
  const out: unknown[] = []
  const re = /<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi
  for (const m of html.matchAll(re)) {
    try {
      const parsed = JSON.parse(m[1].trim())
      const stack = Array.isArray(parsed) ? [...parsed] : [parsed]
      while (stack.length) {
        const node = stack.shift()
        if (!node || typeof node !== 'object') continue
        out.push(node)
        const graph = (node as Record<string, unknown>)['@graph']
        if (Array.isArray(graph)) stack.push(...graph)
      }
    } catch {}
  }
  return out
}

const isType = (node: unknown, type: string) => {
  const t = (node as Record<string, unknown>)?.['@type']
  return t === type || (Array.isArray(t) && t.includes(type))
}

const first = <T>(v: T | T[] | undefined): T | undefined => (Array.isArray(v) ? v[0] : v)

const toNum = (v: unknown) => {
  if (v === undefined || v === null || v === '') return undefined
  const n = Number(String(v).replace(',', '.'))
  return Number.isFinite(n) ? n : undefined
}

function imagesOf(v: unknown): string[] {
  const list = Array.isArray(v) ? v : v ? [v] : []
  return list
    .map((f) => (typeof f === 'string' ? f : f && typeof f === 'object' ? ((f as Record<string, string>).url ?? (f as Record<string, string>).contentUrl) : undefined))
    .filter((x): x is string => !!x)
}

export function galleryImages(html: string, url: string) {
  const found = new Map<string, string>()
  for (const m of html.matchAll(/(?:https?:)?\/\/[^"'\s()<>]+\/media\/catalog\/product\/[^"'\s()<>]+?\.(?:jpe?g|png|webp)/gi)) {
    let u: string
    try {
      u = new URL(m[0].startsWith('//') ? `https:${m[0]}` : m[0], url).toString()
    } catch {
      continue
    }
    const key = u.split('/').pop()!
    if (!found.has(key)) found.set(key, u)
  }
  return [...found.values()]
}

export function extractProduct(html: string, url: string): ProductData | null {
  const product = extractJsonLd(html).find((n) => isType(n, 'Product')) as Record<string, unknown> | undefined
  if (product) {
    const offers = first(product.offers as Record<string, unknown> | Record<string, unknown>[] | undefined)
    const aggregate = offers && isType(offers, 'AggregateOffer') ? offers : undefined
    const rating = product.aggregateRating as Record<string, unknown> | undefined
    const brand = product.brand
    return {
      url,
      name: String(product.name ?? '').trim(),
      brand: typeof brand === 'string' ? brand : ((brand as Record<string, string> | undefined)?.name ?? undefined),
      sku: product.sku ? String(product.sku) : undefined,
      description: product.description ? decodeEntities(String(product.description)).slice(0, 600) : undefined,
      image: imagesOf(product.image)[0],
      images: [...new Set([...imagesOf(product.image), ...galleryImages(html, url)])].slice(0, 12),
      price: toNum(aggregate?.lowPrice ?? offers?.price),
      highPrice: toNum(aggregate?.highPrice),
      currency: (offers?.priceCurrency as string | undefined) ?? undefined,
      availability: offers?.availability ? String(offers.availability).split('/').pop() : undefined,
      ratingValue: toNum(rating?.ratingValue),
      reviewCount: toNum(rating?.reviewCount ?? rating?.ratingCount),
      source: 'json-ld',
    }
  }
  const meta = metaTags(html)
  const name = meta['og:title'] ?? extractMeta(html).title
  if (!name) return null
  return {
    url,
    name,
    image: meta['og:image'],
    images: [...new Set([...(meta['og:image'] ? [meta['og:image']] : []), ...galleryImages(html, url)])].slice(0, 12),
    description: meta['og:description'] ?? meta['description'],
    price: toNum(meta['product:price:amount'] ?? meta['og:price:amount'] ?? meta['price']),
    currency: meta['product:price:currency'] ?? meta['og:price:currency'] ?? meta['pricecurrency'],
    source: 'meta',
  }
}
