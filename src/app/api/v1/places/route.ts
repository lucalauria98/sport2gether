import { NextResponse } from 'next/server'
import { placesInBBox } from '@/lib/places'
import { MAX_PLACES, apiError, parseBBox } from '@/lib/api-v1'

/**
 * Orte im Kartenausschnitt, nur oeffentlich zugaengliche (wie die Webkarte).
 * Mit events=1 nur Orte mit kommenden Terminen, dann jeder Zugang: Ein Termin
 * am Vereinsplatz steht auch in der Liste "In deiner Naehe".
 */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams
  const box = parseBBox(params.get('bbox'))
  if (!box.ok) return apiError(box.message, box.status)
  const eventsOnly = params.get('events') === '1'

  const found = await placesInBBox(
    box.west, box.south, box.east, box.north, [], MAX_PLACES, eventsOnly ? [] : ['public'], eventsOnly,
  )
  const places = eventsOnly ? found.filter((p) => (p.upcoming ?? 0) > 0) : found
  return NextResponse.json({
    places: places.map((p) => ({
      id: p.id,
      name: p.name,
      lat: p.lat,
      lon: p.lon,
      features: p.features,
      upcoming: p.upcoming ?? 0,
    })),
    truncated: found.length >= MAX_PLACES,
  })
}
