import { NextResponse } from 'next/server'
import { cancelEvent, getEvent, hasEnded } from '@/lib/events'
import { canManage } from '@/lib/event-write'
import { EVENT_GONE, apiError, eventDetail, findEvent, readJson, requireApiUser } from '@/lib/api-v1'

type Ctx = { params: Promise<{ id: string }> }

/** Termin absagen. Nur wer ihn angelegt hat. Alle Zugesagten erfahren es. */
export async function POST(request: Request, { params }: Ctx) {
  const user = await requireApiUser(request)
  if (user instanceof NextResponse) return user
  const { id } = await params
  const ev = await findEvent(id)
  if (!ev) return apiError(EVENT_GONE, 404)

  // Rechtepruefung im Anwendungscode, siehe KONZEPT.md Abschnitt 7 Regel 2.
  if (!canManage(ev, user)) {
    return apiError('Nur wer den Termin angelegt hat, kann ihn absagen.', 403)
  }
  if (ev.status === 'cancelled') return apiError('Dieser Termin ist schon abgesagt.', 400)
  if (hasEnded(ev)) return apiError('Dieser Termin ist schon vorbei.', 400)

  const body = await readJson(request)
  const reason = String(body.reason ?? '').trim().slice(0, 500) || null
  await cancelEvent(id, reason)
  return NextResponse.json(await eventDetail((await getEvent(id))!, user))
}
