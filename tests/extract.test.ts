import { describe, expect, it } from 'vitest'
import { extractMeta, extractProduct } from '../src/lib/extract'
import { htmlToText, quoteInText, slugify } from '../src/lib/text'

const JSONLD_PAGE = `<html><head><title>Just Whey &ndash; GymBeam</title>
<meta name="theme-color" content="#ff8c32">
<script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"BreadcrumbList"},{"@type":"Product","name":"Protein Just Whey - GymBeam","brand":{"@type":"Brand","name":"GymBeam"},"image":["https://cdn.example/just-whey.jpg"],"offers":{"@type":"Offer","price":"24.95","priceCurrency":"EUR","availability":"https://schema.org/InStock"},"aggregateRating":{"ratingValue":"4.7","reviewCount":"1234"}}]}</script>
</head><body><h1>Just Whey</h1><p>Sadrži 21 g proteina po porciji.</p><script>var x = 1</script></body></html>`

const META_PAGE = `<html><head><meta property="og:title" content="Maslac od kikirikija"><meta property="og:image" content="https://cdn.example/pb.jpg"><meta property="product:price:amount" content="4,90"><meta property="product:price:currency" content="EUR"></head></html>`

describe('extractProduct', () => {
  it('čita Product iz JSON-LD grafa', () => {
    const p = extractProduct(JSONLD_PAGE, 'https://gymbeam.hr/x.html')!
    expect(p).toMatchObject({ name: 'Protein Just Whey - GymBeam', brand: 'GymBeam', price: 24.95, currency: 'EUR', availability: 'InStock', ratingValue: 4.7, reviewCount: 1234, source: 'json-ld' })
    expect(p.image).toBe('https://cdn.example/just-whey.jpg')
  })

  it('pada na meta oznake kad nema JSON-LD', () => {
    const p = extractProduct(META_PAGE, 'https://gymbeam.hr/y.html')!
    expect(p).toMatchObject({ name: 'Maslac od kikirikija', price: 4.9, currency: 'EUR', source: 'meta' })
  })

  it('vraća null bez podataka', () => {
    expect(extractProduct('<html></html>', 'https://x')).toBeNull()
  })
})

describe('extractMeta i tekst', () => {
  it('čita theme-color i naslov', () => {
    expect(extractMeta(JSONLD_PAGE)).toMatchObject({ themeColor: '#ff8c32', title: 'Just Whey – GymBeam' })
  })

  it('uklanja skripte iz teksta', () => {
    const t = htmlToText(JSONLD_PAGE)
    expect(t).toContain('Sadrži 21 g proteina po porciji.')
    expect(t).not.toContain('var x')
  })

  it('pronalazi citat neovisno o razmacima i velikim slovima', () => {
    const t = htmlToText(JSONLD_PAGE)
    expect(quoteInText('sadrži 21 g  proteina', t)).toBe(true)
    expect(quoteInText('Sadrži 25 g proteina', t)).toBe(false)
    expect(quoteInText('21 g', t)).toBe(false)
  })

  it('slugify podržava hrvatske znakove', () => {
    expect(slugify('Proteinski čips – GymBeam Đumbir')).toBe('proteinski-cips-gymbeam-dumbir')
  })
})
