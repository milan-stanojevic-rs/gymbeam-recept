import sharp from 'sharp'

export async function borderWhiteness(buf: Buffer) {
  const size = 64
  const { data, info } = await sharp(buf).flatten({ background: '#ffffff' }).resize(size, size, { fit: 'fill' }).raw().toBuffer({ resolveWithObject: true })
  const ch = info.channels
  let white = 0
  let total = 0
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      if (x > 3 && x < size - 4 && y > 3 && y < size - 4) continue
      const i = (y * size + x) * ch
      total++
      if (data[i] > 232 && data[i + 1] > 232 && data[i + 2] > 232) white++
    }
  return white / total
}

export async function scoreCandidates(candidates: string[], fetchImage: (url: string) => Promise<Buffer>) {
  const scored: { url: string; buf: Buffer; score: number }[] = []
  for (const url of candidates) {
    try {
      const buf = await fetchImage(url)
      scored.push({ url, buf, score: await borderWhiteness(buf) })
    } catch {}
  }
  scored.sort((a, b) => b.score - a.score)
  return scored
}

export async function cleanPackshot(buf: Buffer, dest: string) {
  await sharp(buf)
    .flatten({ background: '#ffffff' })
    .trim({ background: '#ffffff', threshold: 12 })
    .extend({ top: 24, bottom: 24, left: 24, right: 24, background: '#ffffff' })
    .png()
    .toFile(dest)
}
