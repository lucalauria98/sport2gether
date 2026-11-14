import { NextResponse } from 'next/server'
import { getEvent } from '@/lib/events'
import { confirmAttendance } from '@/lib/trust'
import { EVENT_GONE, apiError, eventDetail, findEvent, readJson, requireApiUser } from '@/lib/api-v1'

type Ctx = { params: Promise<{ id: string }> }

/**
 * Nach dem Termin bestaetigen, wer da war (E22). Nur wer ihn angelegt hat.
 * Eingabe { "present": ["<user-id>", ...] }. Antwort: der Termin.
 */
export async function POST(request: Request, { params }: Ctx) {
  const user = await requireApiUser(request)
  if (user instanceof NextResponse) return user
  const { id } = await params
  const ev = await findEvent(id)
  if (!ev) return apiError(EVENT_GONE, 404)

  const body = await readJson(request)
  const result = await confirmAttendance(ev, user.id, body.present)
  if (!result.ok) return apiError(result.error, result.status)
  return NextResponse.json(await eventDetail((await getEvent(id))!, user))
}
