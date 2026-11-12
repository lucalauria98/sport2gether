import { NextResponse } from 'next/server'
import { getEvent, joinEvent } from '@/lib/events'
import { fanOutJoin } from '@/lib/fanout'
import { EVENT_GONE, apiError, eventDetail, findEvent, readJson, requireApiUser } from '@/lib/api-v1'

type Ctx = { params: Promise<{ id: string }> }

/**
 * Zusagen. Ist der Termin voll, landet man auf der Warteliste (E12).
 * Antwort: der Termin wie bei GET, my_status sagt, wo man steht.
 */
export async function POST(request: Request, { params }: Ctx) {
  const user = await requireApiUser(request)
  if (user instanceof NextResponse) return user
  const { id } = await params
  if (!(await findEvent(id))) return apiError(EVENT_GONE, 404)

  const body = await readJson(request)
  const message = String(body.message ?? '').trim().slice(0, 300) || null
  try {
    await joinEvent(id, user.id, message)
  } catch (err) {
    return apiError((err as Error).message, 400)
  }
  // Wer dieser Person folgt, erfaehrt von der Zusage, wie auf der Webseite.
  await fanOutJoin(id, user.id)

  return NextResponse.json(await eventDetail((await getEvent(id))!, user))
}
