import { NextResponse } from 'next/server'
import { ensureMigrated } from '@/db'
import { addPostFeedback } from '@/db/repo'

export const runtime = 'nodejs'

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  await ensureMigrated()
  const { id } = await params
  const body = (await req.json()) as { postId: string; verdict: 'approved' | 'rejected'; comment?: string }
  if (!body.postId || !['approved', 'rejected'].includes(body.verdict)) return NextResponse.json({ error: 'Neispravan zahtjev' }, { status: 400 })
  await addPostFeedback(id, body.postId, body.verdict, body.comment)
  return NextResponse.json({ ok: true })
}
