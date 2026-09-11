import type { MetadataRoute } from 'next'
import { APP_URL } from '@/lib/brand'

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
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: ['/e/', '/profil', '/benachrichtigungen', '/anmelden', '/api/'],
    },
    sitemap: `${APP_URL}/sitemap.xml`,
  }
}
