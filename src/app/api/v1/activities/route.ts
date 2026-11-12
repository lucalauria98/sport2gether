import { NextResponse } from 'next/server'
import { ACTIVITIES, activitiesForFeatures } from '@/lib/activities'
import { getPlace } from '@/lib/places'
import { UUID_RE } from '@/lib/api-v1'

/**
 * Aktivitaeten fuer das Formular. Mit place_id stehen die zur Ausstattung
 * passenden vorne in suggested. Die Aktivitaet bleibt trotzdem frei (E4).
 */
export async function GET(request: Request) {
  const placeId = new URL(request.url).searchParams.get('place_id')
  const place = placeId && UUID_RE.test(placeId) ? await getPlace(placeId) : null
  const pick = (a: { key: string; label: string }) => ({ key: a.key, label: a.label })
  return NextResponse.json({
    suggested: place ? activitiesForFeatures(place.features).map(pick) : [],
    all: ACTIVITIES.map(pick),
  })
}
