import fs from 'node:fs/promises'
import path from 'node:path'
import { Resvg } from '@resvg/resvg-js'
import satori from 'satori'
import sharp from 'sharp'
import { config } from '../config'
import { ensureDir } from '../storage'
import type { Img, SNode } from './h'

type SatoriFont = { name: string; data: Buffer; weight: 400 | 500 | 600 | 700 | 800 | 900; style: 'normal' }
let fonts: SatoriFont[] | null = null

async function loadFonts() {
  if (fonts) return fonts
  const dir = path.join(config.root, 'assets/fonts')
  const out: SatoriFont[] = []
  for (const weight of [500, 600, 700, 800, 900] as const)
    out.push({ name: 'Montserrat', weight, style: 'normal', data: await fs.readFile(path.join(dir, `Montserrat-${weight}.ttf`)) })
  return (fonts = out)
}

export async function renderPng(node: SNode, width: number, height: number, outPath?: string) {
  const svg = await satori(node as unknown as Parameters<typeof satori>[0], { width, height, fonts: await loadFonts() })
  const png = new Resvg(svg, { fitTo: { mode: 'width', value: width }, font: { loadSystemFonts: false } }).render().asPng()
  if (outPath) {
    await ensureDir(path.dirname(outPath))
    await fs.writeFile(outPath, png)
  }
  return Buffer.from(png)
}

export async function loadImg(input: string | Buffer, opts: { maxWidth?: number; maxHeight?: number; format?: 'png' | 'jpeg' } = {}): Promise<Img> {
  const format = opts.format ?? 'png'
  let pipeline = sharp(input).rotate()
  if (opts.maxWidth || opts.maxHeight) pipeline = pipeline.resize({ width: opts.maxWidth, height: opts.maxHeight, fit: 'inside', withoutEnlargement: true })
  const { data, info } = await (format === 'jpeg' ? pipeline.jpeg({ quality: 90 }) : pipeline.png()).toBuffer({ resolveWithObject: true })
  return { uri: `data:image/${format};base64,${data.toString('base64')}`, width: info.width, height: info.height }
}

export async function coverImg(input: string | Buffer, width: number, height: number): Promise<Img> {
  const data = await sharp(input).rotate().resize(width, height, { fit: 'cover', position: 'attention' }).jpeg({ quality: 90 }).toBuffer()
  return { uri: `data:image/jpeg;base64,${data.toString('base64')}`, width, height }
}

export function fitHeight(image: Img, height: number): Img {
  return { ...image, width: Math.round((image.width / image.height) * height), height }
}

export function fitBox(image: Img, maxW: number, maxH: number): Img {
  const scale = Math.min(maxW / image.width, maxH / image.height)
  return { ...image, width: Math.round(image.width * scale), height: Math.round(image.height * scale) }
}

export async function toJpegForReview(file: string, width = 768) {
  return sharp(file).resize({ width, withoutEnlargement: true }).jpeg({ quality: 82 }).toBuffer()
}

export async function imageSize(file: string) {
  const m = await sharp(file).metadata()
  return { width: m.width ?? 0, height: m.height ?? 0 }
}
