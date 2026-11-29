import { z } from 'zod'

export const PostFormat = z.enum(['carousel', 'single', 'reel'])
export type PostFormat = z.infer<typeof PostFormat>

export const Brief = z.object({
  brand: z.string().min(2),
  instagram: z.string().url(),
  website: z.string().url(),
  market: z.string().default('Hrvatska'),
  language: z.string().default('hrvatski'),
  products: z.array(z.object({ url: z.string().url(), note: z.string().optional(), packshot: z.string().optional() })).min(1).max(5),
  audience: z.string().min(5),
  tone: z.string().optional().describe('Željeni ton komunikacije, ako ga naručitelj zadaje'),
  creativeDirection: z.string().optional().describe('Željeni kreativni smjer, ako ga naručitelj zadaje'),
  goals: z.array(z.string()).min(1),
  inspiration: z.array(z.string()).default([]),
  constraints: z.array(z.string()).default([]),
  formats: z.array(PostFormat).length(3).default(['carousel', 'single', 'reel']),
  allowedDomains: z.array(z.string()).default([]),
  assets: z.object({
    logo: z.string(),
    instagramScreenshots: z.array(z.string()).default([]),
    references: z.array(z.string()).default([]),
  }),
  brandOverrides: z
    .object({
      primaryColor: z.string().optional(),
      darkColor: z.string().optional(),
      lightColor: z.string().optional(),
    })
    .default({}),
})
export type Brief = z.infer<typeof Brief>

export const BriefReview = z.object({
  summary: z.string().describe('Jedna do dvije rečenice: što brif traži.'),
  gaps: z.array(z.string()).describe('Informacije koje nedostaju ili su nejasne; prazno ako je brif potpun.'),
  assumptions: z.array(z.string()).describe('Pretpostavke koje će recept koristiti umjesto podataka koji nedostaju.'),
})
export type BriefReview = z.infer<typeof BriefReview>

export const SourceRef = z.object({
  url: z.string().describe('URL izvora; za Instagram snimke zaslona koristi "screenshot:<naziv datoteke>".'),
  quote: z.string().optional().describe('Doslovni kratki citat iz izvora (5–25 riječi) koji potvrđuje tvrdnju. Obavezno za tekstualne izvore.'),
})

export const Fact = z.object({
  id: z.string().describe('Kratki identifikator, npr. f1, f2…'),
  claim: z.string(),
  status: z.enum(['verified', 'assumption', 'unavailable']),
  sources: z.array(SourceRef),
})
export type Fact = z.infer<typeof Fact>

export const BrandAnalysisLLM = z.object({
  summary: z.string(),
  positioning: z.array(Fact),
  audience: z.array(Fact),
  tone: z.object({
    description: z.string(),
    address: z.enum(['ti', 'vi', 'mixed']).describe('Kako se brend obraća publici na Instagramu.'),
    vocabulary: z.array(z.string()).describe('Tipične riječi/fraze brenda.'),
    emoji: z.string().describe('Kako i koliko koristi emoji.'),
    evidence: z.array(Fact),
  }),
  visual: z.object({
    primaryColor: z.string().describe('HEX'),
    secondaryColors: z.array(z.string()).describe('HEX vrijednosti'),
    darkColor: z.string().describe('HEX za tamne pozadine'),
    lightColor: z.string().describe('HEX za svijetle pozadine'),
    typography: z.string(),
    photoStyle: z.string(),
    people: z.string().describe('Kako se prikazuju osobe.'),
    productDepiction: z.string().describe('Kako se prikazuju proizvodi i pakiranja.'),
    evidence: z.array(Fact),
  }),
  contentThemes: z.array(Fact),
  productFacts: z
    .array(
      z.object({
        productId: z.string(),
        facts: z.array(Fact).describe('Svojstva proizvoda (sastav, gramaža, okusi, nutritivne vrijednosti) s doslovnim citatom sa stranice proizvoda.'),
      }),
    )
    .describe('Činjenice o proizvodima koje nisu cijena; cijene dolaze iz strukturiranih podataka.'),
  opportunities: z.array(z.string()).describe('Prilike za sadržaj koje brend trenutno ne koristi dovoljno.'),
  doNot: z.array(z.string()).describe('Što izbjegavati da bi sadržaj ostao u duhu brenda i bio točan.'),
  unavailableSources: z.array(z.object({ source: z.string(), reason: z.string() })),
})
export type BrandAnalysisLLM = z.infer<typeof BrandAnalysisLLM>

export interface VerifiedProduct {
  id: string
  url: string
  name: string
  brand?: string
  price?: number
  priceHigh?: number
  currency?: string
  availability?: string
  ratingValue?: number
  reviewCount?: number
  description?: string
  imageUrl?: string
  packshot?: string
  packshotScore?: number
  dataSource: 'json-ld' | 'meta' | 'unavailable'
}

export interface FactCheckNote {
  factId: string
  from: Fact['status']
  to: Fact['status']
  reason: string
}

export interface BrandAnalysis extends BrandAnalysisLLM {
  products: VerifiedProduct[]
  siteMeta: { url: string; title?: string; description?: string; themeColor?: string }
  factChecks: FactCheckNote[]
  sources: { url: string; title?: string; fetchedAt: string; file: string; ok: boolean; status?: number }[]
}

export const Slide = z.object({
  kind: z.enum(['cover', 'content', 'product']),
  headline: z.string().describe('Kratki naslov slajda (do ~7 riječi).'),
  body: z.string().optional().describe('Tijelo slajda, do ~30 riječi. Za cover i product može biti prazno.'),
  factIds: z.array(z.string()).default([]),
})

export const ReelScene = z.object({
  prompt: z.string().describe('Engleski prompt za video model: radnja, kadar, svjetlo, kretanje kamere. Bez teksta, logotipa i pakiranja proizvoda.'),
  overlay: z.string().describe('Kratki tekst preko kadra na hrvatskom (do ~8 riječi).'),
})

export const PlannedPost = z.object({
  id: z.enum(['post-1', 'post-2', 'post-3']),
  format: PostFormat,
  goal: z.enum(['spremanja', 'komentari', 'doseg', 'kupnja']),
  goalDetail: z.string().describe('Mjerljiv cilj i zašto baš on.'),
  title: z.string().describe('Radni naziv objave.'),
  concept: z.string(),
  rationale: z.string().describe('Zašto ovaj pristup odgovara brendu i publici; referenciraj analizu.'),
  productIds: z.array(z.string()).min(1),
  scenePrompt: z
    .string()
    .describe('Engleski prompt za glavnu generiranu sliku/pozadinu (4:5 za karusel i sliku). Opiši scenu, svjetlo, kadar, boje brenda. Bez teksta i bez logotipa.'),
  slides: z.array(Slide).optional().describe('Samo za karusel: 5–8 slajdova, prvi cover, zadnji product.'),
  hero: z
    .object({ headline: z.string(), subline: z.string().optional() })
    .optional()
    .describe('Samo za single: tekst na slici.'),
  reel: z
    .object({
      scenes: z.array(ReelScene),
      endcard: z.object({ headline: z.string(), cta: z.string() }),
      coverTitle: z.string(),
    })
    .optional()
    .describe('Samo za reel.'),
  captionBrief: z.string().describe('Smjernice za opis objave: ključna poruka, CTA, ton.'),
  factIds: z.array(z.string()).describe('ID-jevi provjerenih činjenica koje objava koristi.'),
})
export type PlannedPost = z.infer<typeof PlannedPost>

export const ContentPlan = z.object({
  strategy: z.string().describe('Kako tri objave zajedno ostvaruju ciljeve brifa.'),
  posts: z.array(PlannedPost).length(3),
})
export type ContentPlan = z.infer<typeof ContentPlan>

export const Captions = z.object({
  posts: z
    .array(
      z.object({
        postId: z.enum(['post-1', 'post-2', 'post-3']),
        caption: z.string().describe('Opis objave na hrvatskom, bez hashtagova.'),
        hashtags: z.array(z.string()).describe('5–12 hashtagova, s #.'),
        altText: z.string().describe('Alternativni tekst za pristupačnost.'),
        factIds: z.array(z.string()),
      }),
    )
    .length(3),
})
export type Captions = z.infer<typeof Captions>

export const FidelityCheck = z.object({
  productIdentical: z.boolean().describe('Je li pakiranje istog oblika, boja i etikete kao na referenci.'),
  labelReadable: z.boolean(),
  score: z.number().min(1).max(5),
  issues: z.array(z.string()),
})
export type FidelityCheck = z.infer<typeof FidelityCheck>

export const PostReview = z.object({
  scores: z.object({
    brandConsistency: z.number().min(1).max(5),
    productFidelity: z.number().min(1).max(5),
    legibility: z.number().min(1).max(5),
    goalFit: z.number().min(1).max(5),
    language: z.number().min(1).max(5).describe('Ispravnost hrvatskog jezika (ne srpski/bosanski).'),
  }),
  issues: z.array(z.object({ severity: z.enum(['fail', 'warn']), detail: z.string() })),
  suggestions: z.array(z.string()),
})
export type PostReview = z.infer<typeof PostReview>

export const CopyFactCheck = z.object({
  claims: z.array(
    z.object({
      postId: z.string(),
      text: z.string(),
      supportedBy: z.array(z.string()).describe('ID-jevi provjerenih činjenica; prazno ako nije podržano.'),
      verdict: z.enum(['supported', 'unsupported', 'opinion']),
    }),
  ),
})
export type CopyFactCheck = z.infer<typeof CopyFactCheck>

export const PackshotChoice = z.object({
  index: z.number().int().describe('Redni broj kandidata (od 1) na kojem je upravo ovaj proizvod na čistoj pozadini; 0 ako ga nema.'),
  reason: z.string(),
})
