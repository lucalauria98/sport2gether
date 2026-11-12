import { NextResponse } from 'next/server'
import { counts, eventTitle, getEvent } from '@/lib/events'
import { getPlace } from '@/lib/places'
import { activityLabel } from '@/lib/activities'
import { UUID_RE, apiError, isoDate } from '@/lib/api-v1'

type Ctx = { params: Promise<{ id: string }> }

/** Ein Termin. Auch "nur mit Link"-Termine sind ueber ihre Id erreichbar. */
export async function GET(_request: Request, { params }: Ctx) {
  const { id } = await params
  const ev = UUID_RE.test(id) ? await getEvent(id) : null
  // Ist der Ort ausgeblendet, gilt der Termin als nicht mehr da.
  const place = ev ? await getPlace(ev.place_id) : null
  if (!ev || !place) return apiError('Diesen Termin gibt es nicht mehr.', 404)

  const c = await counts(ev.id)
  return NextResponse.json({
    id: ev.id,
    title: eventTitle(ev),
    activity: ev.activity,
    activity_label: activityLabel(ev.activity),
    starts_at: isoDate(ev.starts_at),
    duration_min: ev.duration_min,
    description: ev.description,
    place: { id: place.id, name: place.name, lat: place.lat, lon: place.lon },
    going: c.going,
    max_participants: ev.max_participants,
    min_participants: ev.min_participants,
    waiting: c.waiting,
    status: ev.status,
    cancel_reason: ev.cancel_reason,
  })
}
