'use client'

import { useActionState, useEffect, useRef, useState } from 'react'
import {
  GeolocateControl,
  Map as MlMap,
  Marker,
  NavigationControl,
  type LngLat,
  type MapMouseEvent,
} from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import TagPicker from './TagPicker'
import { createPlaceAction, type ActionState } from '@/lib/actions'
import { FEATURES } from '@/lib/activities'
import { MAP_CENTER as CENTER, MAP_STYLE as STYLE } from '@/lib/map-config'
import { APP_NAME } from '@/lib/brand'

const initial: ActionState = {}
const field =
  'mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 outline-none focus:border-ink'

/**
 * Ort anlegen (KONZEPT.md E2).
 *
 * Ausdruecklich auch fuer Stellen, die OpenStreetMap nicht kennt: eine Wiese,
 * eine Flussstelle zum Schwimmen. Der Nutzer setzt den Punkt selbst.
 */
export default function PlaceForm() {
  const [state, action, pending] = useActionState(createPlaceAction, initial)

  const ref = useRef<HTMLDivElement>(null)
  const mapRef = useRef<MlMap | null>(null)
  const markerRef = useRef<Marker | null>(null)
  const [pos, setPos] = useState<{ lat: number; lon: number } | null>(null)
  const [feats, setFeats] = useState<string[]>([])

  useEffect(() => {
    if (!ref.current || mapRef.current) return

    const map = new MlMap({
      container: ref.current,
      style: STYLE,
      center: CENTER,
      zoom: 14,
    })
    mapRef.current = map

    map.addControl(new NavigationControl({ showCompass: false }), 'top-right')
    map.addControl(
      new GeolocateControl({ positionOptions: { enableHighAccuracy: true } }),
      'top-right',
    )

    const place = (lngLat: LngLat) => {
      const existing = markerRef.current
      if (existing) {
        existing.setLngLat(lngLat)
      } else {
        const marker = new Marker({ color: '#16a34a', draggable: true })
          .setLngLat(lngLat)
          .addTo(map)
        marker.on('dragend', () => {
          const p = marker.getLngLat()
          setPos({ lat: p.lat, lon: p.lng })
        })
        markerRef.current = marker
      }
      setPos({ lat: lngLat.lat, lon: lngLat.lng })
    }

    map.on('click', (e: MapMouseEvent) => place(e.lngLat))

    return () => {
      map.remove()
      mapRef.current = null
      markerRef.current = null
    }
  }, [])

  return (
    <form action={action} className="space-y-5">
      <div className="rounded-2xl border border-line bg-surface p-5">
        <p className="text-sm font-medium">Wo ist der Ort?</p>
        <p className="mt-1 text-xs text-muted">
          Tipp auf die Karte. Den Punkt kannst du danach noch verschieben.
        </p>
        <div ref={ref} className="mt-3 h-72 w-full rounded-xl border border-line" />
        <p className="mt-2 text-xs text-muted">
          {pos
            ? `Punkt gesetzt: ${pos.lat.toFixed(5)}, ${pos.lon.toFixed(5)}`
            : 'Noch kein Punkt gesetzt.'}
        </p>
        <input type="hidden" name="lat" value={pos?.lat ?? ''} />
        <input type="hidden" name="lon" value={pos?.lon ?? ''} />
      </div>

      <div className="space-y-4 rounded-2xl border border-line bg-surface p-5">
        <div>
          <label htmlFor="name" className="block text-sm font-medium">
            Wie heißt der Ort?
          </label>
          <input
            id="name"
            name="name"
            required
            placeholder="Wiese am Wupperufer"
            className={field}
          />
        </div>

        <div>
          <p className="text-sm font-medium">Was gibt es hier?</p>
          <p className="mt-1 text-xs text-muted">
            Einfach eingeben. Die Ausstattung, nicht was du vorhast. Was ihr macht, legst du im
            Termin fest.
          </p>
          <div className="mt-2">
            <TagPicker name="features" options={FEATURES} value={feats} onChange={setFeats} />
          </div>
        </div>

        <div>
          <label htmlFor="description" className="block text-sm font-medium">
            Beschreibung <span className="font-normal text-muted">(freiwillig)</span>
          </label>
          <textarea
            id="description"
            name="description"
            rows={3}
            placeholder="Große Wiese hinter dem Parkplatz. Genug Platz für zwei Tore."
            className={field}
          />
        </div>
      </div>

      {state.error && (
        <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{state.error}</p>
      )}

      <p className="text-xs text-muted">
        Der Ort wird nur in {APP_NAME} gespeichert, nicht in OpenStreetMap. Er ist sofort für
        alle hier sichtbar.
      </p>

      <button
        type="submit"
        disabled={pending || !pos || feats.length === 0}
        className="w-full rounded-lg bg-brand px-4 py-2.5 font-medium text-white transition hover:bg-brand-dark disabled:opacity-50 sm:w-auto"
      >
        {pending
          ? 'Moment …'
          : !pos
            ? 'Erst einen Punkt auf der Karte setzen'
            : feats.length === 0
              ? 'Noch eintragen, was es hier gibt'
              : 'Ort eintragen'}
      </button>
    </form>
  )
}
