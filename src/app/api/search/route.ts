import { NextResponse } from 'next/server'
import { query } from '@/lib/db'
import { featureLabel } from '@/lib/activities'

/**
 * Suche nach Orten und Terminen fuer das Suchfeld.
 * Bewusst simpel: Namensvergleich, keine Volltextsuche.
 */
export async function GET(request: Request) {
  const url = new URL(request.url)
  const q = (url.searchParams.get('q') ?? '').trim()
  const mode = url.searchParams.get('mode') === 'places' ? 'places' : 'all'
  if (q.length < 2) return NextResponse.json({ places: [], events: [] })

  const like = `%${q}%`

  const places = await query<{
    id: string
    name: string
    street: string | null
    lat: number
    lon: number
    features: string[]
  }>(
    `select id, name, street, lat, lon, features
       from place
      where hidden_at is null and not is_meetpoint
        and (name ilike $1 or street ilike $1)
      order by (name ilike $2) desc, name
      limit 8`,
    [like, `${q}%`],
  )

  const events =
    mode === 'places'
      ? []
      : await query<{
          id: string
          title: string | null
          activity: string
          starts_at: Date
          place_name: string
        }>(
          `select e.id, e.title, e.activity, e.starts_at, p.name as place_name
             from event e join place p on p.id = e.place_id
            where e.status = 'active' and e.visibility = 'public'
              and e.starts_at > now() - interval '3 hours'
              and (e.activity ilike $1 or e.title ilike $1 or p.name ilike $1)
            order by e.starts_at
            limit 8`,
          [like],
        )

  return NextResponse.json({
    places: places.map((p) => ({
      ...p,
      summary: p.features.slice(0, 3).map(featureLabel).join(', '),
    })),
    events,
  })
}
