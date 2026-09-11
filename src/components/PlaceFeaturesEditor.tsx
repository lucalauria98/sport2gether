'use client'

import { useActionState, useState } from 'react'
import TagPicker from './TagPicker'
import { updatePlaceFeaturesAction, type ActionState } from '@/lib/actions'
import { FEATURES } from '@/lib/activities'

const initial: ActionState = {}

/**
 * Ausstattung eines Ortes korrigieren, samt Stueckzahl.
 *
 * Jeder darf das (KONZEPT.md E3). Was hier gespeichert wird, ueberschreibt
 * der OSM-Import nicht mehr. Der Weg, es fuer alle zu korrigieren, bleibt
 * OpenStreetMap selbst, dafuer gibt es den Link daneben.
 */
export default function PlaceFeaturesEditor({
  placeId,
  features,
  counts,
}: {
  placeId: string
  features: string[]
  counts: Record<string, number>
}) {
  const [state, action, pending] = useActionState(updatePlaceFeaturesAction, initial)
  const [keys, setKeys] = useState<string[]>(features)
  const [n, setN] = useState<Record<string, number>>(counts)

  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="place_id" value={placeId} />
      <TagPicker
        name="features"
        options={FEATURES}
        value={keys}
        onChange={setKeys}
        counts={n}
        onCountChange={(k, v) => setN((prev) => ({ ...prev, [k]: v }))}
        placeholder="Was steht hier? Eingeben, etwa Basketball …"
      />
      <p className="text-xs text-muted">
        Die Zahl neben dem Eintrag ist die Stückzahl. Zwei Bolzplätze, ein Korb: Fußball 2,
        Basketball 1.
      </p>
      {state.error && <p className="text-sm text-red-700">{state.error}</p>}
      {state.notice && <p className="text-sm text-green-800">{state.notice}</p>}
      <button
        type="submit"
        disabled={pending}
        className="rounded-lg border border-line px-3 py-1.5 text-sm font-medium transition hover:border-ink disabled:opacity-50"
      >
        {pending ? 'Moment …' : 'Speichern'}
      </button>
    </form>
  )
}
