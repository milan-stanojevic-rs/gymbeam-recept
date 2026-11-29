import fs from 'node:fs/promises'
import path from 'node:path'
import { config } from '@/config'
import { mimeOf } from '@/storage'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(_req: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const { path: parts } = await params
  const file = path.resolve(config.dataDir, ...parts.map(decodeURIComponent))
  if (!file.startsWith(config.dataDir + path.sep)) return new Response('Zabranjeno', { status: 403 })
  try {
    const data = await fs.readFile(file)
    return new Response(new Uint8Array(data), {
      headers: {
        'content-type': mimeOf(file),
        'cache-control': 'no-store',
        ...(file.endsWith('.zip') ? { 'content-disposition': `attachment; filename="${path.basename(file)}"` } : {}),
      },
    })
  } catch {
    return new Response('Nema datoteke', { status: 404 })
  }
}
