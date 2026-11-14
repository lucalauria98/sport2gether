import type { MetadataRoute } from 'next'
import { query } from '@/lib/db'
import { APP_URL } from '@/lib/brand'
import { indexingAllowed } from '@/lib/indexing'

/**
 * Verzeichnis aller oeffentlichen Seiten fuer Suchmaschinen (Leitsatz L5).
 *
 * Wird bei Aufruf erzeugt, nicht beim Bauen, weil die Datenbank beim Bauen
 * nicht erreichbar sein muss. Private Termine und Nutzerprofile bleiben
 * draussen.
 */
export const dynamic = 'force-dynamic'
export const revalidate = 3600

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // Ohne ALLOW_INDEXING=true bleibt die Sitemap leer.
  if (!indexingAllowed()) return []

  const [places, events] = await Promise.all([
    query<{ id: string; created_at: Date }>(
      `select id, created_at from place where hidden_at is null and not is_meetpoint order by created_at desc limit 45000`,
    ),
    query<{ id: string; created_at: Date }>(
      `select id, created_at from event
        where visibility = 'public' and status = 'active' and starts_at > now()
        order by starts_at limit 4000`,
    ),
  ])

  return [
    { url: APP_URL, changeFrequency: 'daily', priority: 1 },
    ...places.map((p) => ({
      url: `${APP_URL}/orte/${p.id}`,
      lastModified: new Date(p.created_at),
      changeFrequency: 'weekly' as const,
      priority: 0.7,
    })),
    ...events.map((e) => ({
      url: `${APP_URL}/events/${e.id}`,
      lastModified: new Date(e.created_at),
      changeFrequency: 'daily' as const,
      priority: 0.5,
    })),
  ]
}
