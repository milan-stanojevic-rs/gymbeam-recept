import fs from 'node:fs/promises'
import path from 'node:path'
import { NextResponse } from 'next/server'
import { config } from '@/config'

export const runtime = 'nodejs'

export async function GET() {
  const brief = JSON.parse(await fs.readFile(path.join(config.root, 'briefs/gymbeam-hr.json'), 'utf8'))
  return NextResponse.json(brief)
}
