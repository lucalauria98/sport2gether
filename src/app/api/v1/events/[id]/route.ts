import { NextResponse } from 'next/server'
import { getEvent } from '@/lib/events'
import { updateEvent } from '@/lib/event-write'
import {
  EVENT_GONE,
  apiError,
  apiUser,
  eventDetail,
  findEvent,
  readJson,
  requireApiUser,
} from '@/lib/api-v1'

type Ctx = { params: Promise<{ id: string }> }

/** Ein Termin. Auch "nur mit Link"-Termine sind ueber ihre Id erreichbar. */
export async function GET(request: Request, { params }: Ctx) {
  const { id } = await params
  const ev = await findEvent(id)
  if (!ev) return apiError(EVENT_GONE, 404)
  return NextResponse.json(await eventDetail(ev, await apiUser(request)))
}

/** Termin aendern. Nur wer ihn angelegt hat. Fehlende Felder bleiben. */
export async function PATCH(request: Request, { params }: Ctx) {
  const user = await requireApiUser(request)
  if (user instanceof NextResponse) return user
  const { id } = await params
  if (!(await findEvent(id))) return apiError(EVENT_GONE, 404)

  const body = await readJson(request)
  // Ort und Sichtbarkeit aendert die App nicht.
  delete body.place_id
  delete body.visibility
  const result = await updateEvent(user, id, body)
  if (!result.ok) return apiError(result.error, result.status ?? 400, result.field)

  return NextResponse.json(await eventDetail((await getEvent(id))!, user))
}
