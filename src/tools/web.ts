import fs from 'node:fs/promises'
import path from 'node:path'
import { extractJsonLd, extractMeta, extractProduct, type PageMeta, type ProductData } from '../lib/extract'
import { htmlToText, sha, truncate } from '../lib/text'
import { ensureDir, writeJson } from '../storage'

const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36'

export interface FetchedPage {
  url: string
  ok: boolean
  status?: number
  html: string
  text: string
  meta: PageMeta
  file: string
  fetchedAt: string
  error?: string
}

export class SourceStore {
  private pages = new Map<string, FetchedPage>()

  constructor(
    private dir: string,
    private allowedHosts: string[],
  ) {}

  isAllowed(url: string) {
    try {
      const host = new URL(url).hostname.replace(/^www\./, '')
      return this.allowedHosts.some((h) => host === h || host.endsWith(`.${h}`))
    } catch {
      return false
    }
  }

  all() {
    return [...this.pages.values()]
  }

  get(url: string) {
    return this.pages.get(url)
  }

  async fetch(url: string): Promise<FetchedPage> {
    const hit = this.pages.get(url)
    if (hit) return hit
    if (!this.isAllowed(url)) throw new Error(`Domena nije dopuštena: ${url}. Dopuštene: ${this.allowedHosts.join(', ')}`)
    await ensureDir(this.dir)
    const file = path.join(this.dir, `${sha(url).slice(0, 16)}.txt`)
    const fetchedAt = new Date().toISOString()
    let page: FetchedPage
    try {
      const res = await fetch(url, {
        headers: { 'user-agent': UA, 'accept-language': 'hr-HR,hr;q=0.9,en;q=0.6', accept: 'text/html,application/xhtml+xml' },
        redirect: 'follow',
        signal: AbortSignal.timeout(25_000),
      })
      const html = await res.text()
      page = { url, ok: res.ok, status: res.status, html, text: htmlToText(html), meta: extractMeta(html), file, fetchedAt }
      if (!res.ok) page.error = `HTTP ${res.status}`
    } catch (e) {
      page = { url, ok: false, html: '', text: '', meta: {}, file, fetchedAt, error: (e as Error).message }
    }
    await fs.writeFile(file, `URL: ${url}\nDohvaćeno: ${fetchedAt}\nStatus: ${page.status ?? page.error}\n\n${page.text}`)
    this.pages.set(url, page)
    await writeJson(path.join(this.dir, 'index.json'), this.all().map(({ html, text, ...rest }) => rest))
    return page
  }

  async product(url: string): Promise<{ page: FetchedPage; product: ProductData | null }> {
    const page = await this.fetch(url)
    return { page, product: page.ok ? extractProduct(page.html, url) : null }
  }

  async describe(url: string, maxChars = 14000) {
    const page = await this.fetch(url)
    if (!page.ok) return `Stranica nije dostupna (${page.error}).`
    const jsonLdTypes = extractJsonLd(page.html)
      .map((n) => (n as Record<string, unknown>)['@type'])
      .filter(Boolean)
    const links = [...page.html.matchAll(/<a\b[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)]
      .map((m) => {
        try {
          return { href: new URL(m[1], url).toString(), label: htmlToText(m[2]).slice(0, 60) }
        } catch {
          return null
        }
      })
      .filter((l): l is { href: string; label: string } => !!l && !!l.label && this.isAllowed(l.href))
      .slice(0, 60)
    return [
      `URL: ${url}`,
      `Naslov: ${page.meta.title ?? '-'}`,
      `Meta opis: ${page.meta.description ?? '-'}`,
      `theme-color: ${page.meta.themeColor ?? '-'}`,
      `JSON-LD tipovi: ${JSON.stringify(jsonLdTypes)}`,
      `Poveznice (dio): ${links.map((l) => `${l.label} → ${l.href}`).join(' | ')}`,
      '',
      'TEKST STRANICE:',
      truncate(page.text, maxChars),
    ].join('\n')
  }
}
