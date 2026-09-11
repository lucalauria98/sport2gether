/**
 * Kopiert den MapLibre-Worker nach public/maplibre/.
 *
 * MapLibre 6 laedt seinen Web Worker als eigene Datei und leitet deren
 * Adresse aus import.meta.url ab. Unter Turbopack zeigt diese Adresse ins
 * Leere, der Worker kommt als 404-HTML zurueck und die Karte bleibt leer.
 *
 * Deshalb liegen Worker und sein Shared-Chunk als statische Dateien unter
 * /maplibre/ und src/lib/map-config.ts setzt die Adresse per setWorkerUrl().
 *
 * Laeuft automatisch vor dev, build und nach install. Immer die Version, die
 * gerade installiert ist, deshalb kein Eintrag in Git.
 */
import { copyFileSync, mkdirSync, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const src = join(root, 'node_modules', 'maplibre-gl', 'dist')
const dest = join(root, 'public', 'maplibre')

const files = ['maplibre-gl-worker.mjs', 'maplibre-gl-shared.mjs']

if (!existsSync(src)) {
  console.error('maplibre-gl ist nicht installiert. Erst npm install.')
  process.exit(1)
}

mkdirSync(dest, { recursive: true })
for (const f of files) copyFileSync(join(src, f), join(dest, f))
console.log(`MapLibre-Worker nach public/maplibre/ kopiert (${files.length} Dateien).`)
