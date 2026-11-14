import { NextResponse } from 'next/server'
import { query } from '@/lib/db'
import { accessLabel, featureLabel } from '@/lib/activities'
import { distanceM } from '@/lib/areas'

/**
 * Orte suchen, nach Name oder Strasse, fuer "Termin anlegen" in der App.
 * Mit lat und lon stehen nahe Orte vorne. Bewusst simpel, wie die Suche der
 * Webseite: Namensvergleich, keine Volltextsuche.
 */
export async function GET(request: Request) {
  const url = new URL(request.url)
  const q = (url.searchParams.get('q') ?? '').trim().slice(0, 80)
  const lat = Number(url.searchParams.get('lat'))
  const lon = Number(url.searchParams.get('lon'))
  const near = Number.isFinite(lat) && Number.isFinite(lon) && url.searchParams.has('lat')
  if (q.length < 2) return NextResponse.json({ places: [] })

  // % und _ sind in LIKE Platzhalter, der Text soll woertlich gelten
  const like = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`
  const rows = await query<{
    id: string
    name: string
    street: string | null
    lat: number
    lon: number
    features: string[]
    access_level: string
  }>(
    `select id, name, street, lat, lon, features, access_level
       from place
      where hidden_at is null and not is_meetpoint and (name ilike $1 or street ilike $1)
      order by ${near ? 'power(lat - $2, 2) + power((lon - $3) * 0.63, 2)' : 'name'}
      limit 20`,
    near ? [like, lat, lon] : [like],
  )

  return NextResponse.json({
    places: rows.map((p) => ({
      id: p.id,
      name: p.name,
      street: p.street,
      lat: p.lat,
      lon: p.lon,
      summary: p.features.slice(0, 3).map(featureLabel).join(', '),
      access: { key: p.access_level, label: accessLabel(p.access_level) },
      distance_m: near ? Math.round(distanceM(lat, lon, p.lat, p.lon)) : null,
    })),
  })
}
