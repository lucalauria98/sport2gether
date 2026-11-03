import type { MetadataRoute } from 'next'
import { APP_URL } from '@/lib/brand'
import { indexingAllowed } from '@/lib/indexing'

// Zur Anfrage auswerten, nicht beim Bauen, damit die Variable zur Laufzeit gilt.
export const dynamic = 'force-dynamic'

/**
 * Wegweiser fuer Suchmaschinen.
 *
 * Leitsatz L5: Orte und Termine sind oeffentlich lesbar, damit eine Suche nach
 * "Bolzplatz Solingen Ohligs" hier landen kann. Das ist ein Wachstumskanal,
 * der ohne Werbung funktioniert.
 *
 * Ausgenommen sind Einladungslinks und alles, was nur angemeldet Sinn ergibt.
 */
export default function robots(): MetadataRoute.Robots {
  // Ohne ALLOW_INDEXING=true ist alles gesperrt (Testlauf).
  if (!indexingAllowed()) {
    return { rules: { userAgent: '*', disallow: '/' } }
  }
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: ['/e/', '/profil', '/benachrichtigungen', '/anmelden', '/api/'],
    },
    sitemap: `${APP_URL}/sitemap.xml`,
  }
}
