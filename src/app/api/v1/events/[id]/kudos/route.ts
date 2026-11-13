import { NextResponse } from 'next/server'
import { getEvent } from '@/lib/events'
import { giveKudos } from '@/lib/trust'
import { EVENT_GONE, apiError, eventDetail, findEvent, readJson, requireApiUser } from '@/lib/api-v1'

type Ctx = { params: Promise<{ id: string }> }

/**
 * Abzeichen fuer jemanden, mit dem man bei diesem Termin war (E22), nur
 * positiv. Eingabe { "to": "<user-id>", "kinds": ["zuverlaessig", "freundlich"] }.
 * Setzt genau diese, leer nimmt alle zurueck. Antwort: der Termin.
 */
export async function POST(request: Request, { params }: Ctx) {
  const user = await requireApiUser(request)
  if (user instanceof NextResponse) return user
  const { id } = await params
  const ev = await findEvent(id)
  if (!ev) return apiError(EVENT_GONE, 404)

  const body = await readJson(request)
  const result = await giveKudos(ev, user.id, body.to, body.kinds)
  if (!result.ok) return apiError(result.error, result.status)
  return NextResponse.json(await eventDetail((await getEvent(id))!, user))
}
