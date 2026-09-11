'use client'

import { setWorkerUrl } from 'maplibre-gl'

/**
 * Zentrale Karteneinstellungen fuer alle Kartenkomponenten.
 *
 * Der Kartenstil ist eine einzige Einstellung (KONZEPT.md E10). Der Wechsel
 * von OpenFreeMap auf MapTiler oder eigene Kacheln ist eine Zeile in der .env.
 */

export const MAP_STYLE =
  process.env.NEXT_PUBLIC_MAP_STYLE ?? 'https://tiles.openfreemap.org/styles/liberty'

export const MAP_CENTER: [number, number] = [
  Number(process.env.NEXT_PUBLIC_MAP_CENTER_LNG ?? 7.0075),
  Number(process.env.NEXT_PUBLIC_MAP_CENTER_LAT ?? 51.166),
]

export const MAP_ZOOM = Number(process.env.NEXT_PUBLIC_MAP_ZOOM ?? 13)

/**
 * Der Worker liegt als statische Datei unter /maplibre/, siehe
 * scripts/copy-maplibre-worker.mjs. Ohne diese Zeile sucht MapLibre den
 * Worker relativ zu seinem Bundle, findet ihn unter Turbopack nicht und die
 * Karte bleibt still leer.
 */
if (typeof window !== 'undefined') {
  setWorkerUrl('/maplibre/maplibre-gl-worker.mjs')
}
