import { NextResponse } from 'next/server'
import { getSeries, resumeSeries } from '@/lib/series'
import { canManage } from '@/lib/event-write'
import { UUID_RE, apiError, requireApiUser } from '@/lib/api-v1'

type Ctx = { params: Promise<{ id: string }> }

/** Pausierte Serie wieder starten (E13, Selbstpause). */
export async function POST(request: Request, { params }: Ctx) {
  const user = await requireApiUser(request)
  if (user instanceof NextResponse) return user
  const { id } = await params
  const s = UUID_RE.test(id) ? await getSeries(id) : null
  if (!s) return apiError('Diese Serie gibt es nicht mehr.', 404)
  if (!canManage(s, user)) return apiError('Nur wer die Serie angelegt hat, kann sie starten.', 403)
  if (s.status !== 'paused') return apiError('Diese Serie ist nicht pausiert.', 400)

  await resumeSeries(s.id)
  return NextResponse.json({ ok: true })
}
