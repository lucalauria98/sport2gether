import { NextResponse } from 'next/server'
import { maybeRefreshSeries } from '@/lib/series'
import { getPlace } from '@/lib/places'
import { upcomingAtPlace } from '@/lib/events'
import { UUID_RE, accessInfo, apiError, eventSummary, featureList } from '@/lib/api-v1'

type Ctx = { params: Promise<{ id: string }> }

/** Ein Ort mit seinen kommenden, oeffentlichen Terminen. */
export async function GET(_request: Request, { params }: Ctx) {
  const { id } = await params
  const place = UUID_RE.test(id) ? await getPlace(id) : null
  if (!place) return apiError('Diesen Ort gibt es nicht mehr.', 404)

  maybeRefreshSeries()
  const upcoming = await upcomingAtPlace(place.id)
  const events = await Promise.all(upcoming.map(eventSummary))

  return NextResponse.json({
    id: place.id,
    name: place.name,
    lat: place.lat,
    lon: place.lon,
    street: place.street,
    description: place.description,
    features: featureList(place.features),
    access: accessInfo(place.access_level),
    is_paid: place.is_paid,
    // Frei gewaehlter Treffpunkt (E20): kein Aushang, keine Ortsseite zum Teilen
    meetpoint: place.is_meetpoint,
    events,
  })
}
