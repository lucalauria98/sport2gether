import { NextResponse } from 'next/server'
import { endSeries, getSeries } from '@/lib/series'
import { canManage } from '@/lib/event-write'
import { UUID_RE, apiError, requireApiUser } from '@/lib/api-v1'

type Ctx = { params: Promise<{ id: string }> }

/** Serie beenden: keine neuen Termine, kuenftige werden abgesagt (E13). */
export async function POST(request: Request, { params }: Ctx) {
  const user = await requireApiUser(request)
  if (user instanceof NextResponse) return user
  const { id } = await params
  const s = UUID_RE.test(id) ? await getSeries(id) : null
  if (!s) return apiError('Diese Serie gibt es nicht mehr.', 404)
  if (!canManage(s, user)) return apiError('Nur wer die Serie angelegt hat, kann sie beenden.', 403)
  if (s.status === 'ended') return apiError('Diese Serie ist schon beendet.', 400)

  await endSeries(s.id)
  return NextResponse.json({ ok: true })
}
