import { NextResponse } from 'next/server'
import { placesInBBox } from '@/lib/places'
import { MAX_PLACES, apiError, parseBBox } from '@/lib/api-v1'

/** Orte im Kartenausschnitt, nur oeffentlich zugaengliche (wie die Webkarte). */
export async function GET(request: Request) {
  const box = parseBBox(new URL(request.url).searchParams.get('bbox'))
  if (!box.ok) return apiError(box.message, box.status)

  const places = await placesInBBox(box.west, box.south, box.east, box.north, [], MAX_PLACES, [
    'public',
  ])
  return NextResponse.json({
    places: places.map((p) => ({
      id: p.id,
      name: p.name,
      lat: p.lat,
      lon: p.lon,
      features: p.features,
      upcoming: p.upcoming ?? 0,
    })),
    truncated: places.length >= MAX_PLACES,
  })
}
