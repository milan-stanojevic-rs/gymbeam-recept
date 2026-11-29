import fs from 'node:fs/promises'
import path from 'node:path'
import { config } from './config'

export const runDir = (runId: string, ...parts: string[]) => path.join(config.dataDir, 'runs', runId, ...parts)

export async function ensureDir(dir: string) {
  await fs.mkdir(dir, { recursive: true })
  return dir
}

export async function writeJson(file: string, data: unknown) {
  await ensureDir(path.dirname(file))
  await fs.writeFile(file, JSON.stringify(data, null, 2))
}

export async function readJson<T>(file: string): Promise<T> {
  return JSON.parse(await fs.readFile(file, 'utf8')) as T
}

export async function exists(file: string) {
  try {
    await fs.access(file)
    return true
  } catch {
    return false
  }
}

export const relToData = (abs: string) => path.relative(config.dataDir, abs).split(path.sep).join('/')

export const fileUrl = (abs: string) => `/api/files/${relToData(abs)}`

export function mimeOf(file: string) {
  const ext = path.extname(file).toLowerCase()
  return (
    {
      '.png': 'image/png',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.webp': 'image/webp',
      '.mp4': 'video/mp4',
      '.json': 'application/json',
      '.md': 'text/markdown; charset=utf-8',
      '.txt': 'text/plain; charset=utf-8',
      '.csv': 'text/csv; charset=utf-8',
      '.zip': 'application/zip',
      '.html': 'text/html; charset=utf-8',
    } as Record<string, string>
  )[ext] ?? 'application/octet-stream'
}
