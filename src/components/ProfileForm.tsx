'use client'

import { useActionState, useState } from 'react'
import { suggestActivityAction, updateProfileAction, type ActionState } from '@/lib/actions'
import { ACTIVITIES } from '@/lib/activities'

const initial: ActionState = {}
const field =
  'mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 outline-none focus:border-ink'
const small = 'text-xs text-muted underline'

export default function ProfileForm({
  displayName,
  bio,
  sports,
}: {
  displayName: string
  bio: string | null
  sports: string[]
}) {
  const [state, action, pending] = useActionState(updateProfileAction, initial)
  const [suggestState, suggestAction, suggesting] = useActionState(suggestActivityAction, initial)
  const [chosen, setChosen] = useState<string[]>(sports)

  function toggle(key: string) {
    setChosen((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]))
  }

  return (
    <div className="space-y-4">
      <form action={action} className="space-y-4 rounded-2xl border border-line bg-surface p-5">
        <div>
          <label htmlFor="display_name" className="block text-sm font-medium">
            Name
          </label>
          <input
            id="display_name"
            name="display_name"
            required
            defaultValue={displayName}
            maxLength={60}
            className={field}
          />
          <p className="mt-1 text-xs text-muted">So sehen dich andere. Ein Vorname reicht völlig.</p>
        </div>

        <fieldset>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <legend className="text-sm font-medium">Was machst du?</legend>
            <span className="flex gap-3">
              <button
                type="button"
                className={small}
                onClick={() => setChosen(ACTIVITIES.map((a) => a.key))}
              >
                alle auswählen
              </button>
              <button type="button" className={small} onClick={() => setChosen([])}>
                keine
              </button>
            </span>
          </div>
          <p className="mt-1 text-xs text-muted">
            Hilft anderen einzuschätzen, ob ihr zusammenpasst. Kein Niveau, keine Bewertung.
          </p>
          <div className="mt-3 grid grid-cols-2 gap-1.5 sm:grid-cols-3">
            {ACTIVITIES.map((a) => (
              <label key={a.key} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  name="sports"
                  value={a.key}
                  checked={chosen.includes(a.key)}
                  onChange={() => toggle(a.key)}
                />
                <span>
                  {a.emoji} {a.label}
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        <div>
          <label htmlFor="bio" className="block text-sm font-medium">
            Kurz über dich <span className="font-normal text-muted">(freiwillig)</span>
          </label>
          <textarea
            id="bio"
            name="bio"
            rows={3}
            maxLength={500}
            defaultValue={bio ?? ''}
            placeholder="Spiele seit ewig Fußball, trainiere sonst am Outdoor-Gym."
            className={field}
          />
        </div>

        {state.error && (
          <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{state.error}</p>
        )}
        {state.notice && (
          <p className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800">{state.notice}</p>
        )}

        <button
          type="submit"
          disabled={pending}
          className="rounded-lg bg-brand px-4 py-2.5 font-medium text-white transition hover:bg-brand-dark disabled:opacity-50"
        >
          {pending ? 'Moment …' : 'Speichern'}
        </button>
      </form>

      {/*
        Die Liste bleibt fest (KONZEPT.md E4). Freitext wuerde Filter und Abos
        zerstoeren. Wer etwas vermisst, schlaegt es vor und es wird zentral
        ergaenzt. Eigenes Formular, weil Formulare nicht verschachtelt sein
        duerfen.
      */}
      <form action={suggestAction} className="rounded-2xl border border-dashed border-line p-4">
        <label htmlFor="suggestion" className="block text-sm font-medium">
          Fehlt eine Sportart?
        </label>
        <p className="mt-1 text-xs text-muted">
          Die Liste ist bewusst fest, damit Filter und Benachrichtigungen funktionieren. Schlag
          vor, was fehlt, dann nehmen wir es für alle auf.
        </p>
        <div className="mt-2 flex gap-2">
          <input
            id="suggestion"
            name="text"
            required
            maxLength={120}
            placeholder="z. B. Padel, Rudern, Quidditch"
            className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm outline-none focus:border-ink"
          />
          <button
            type="submit"
            disabled={suggesting}
            className="shrink-0 rounded-lg border border-line px-3 py-2 text-sm font-medium transition hover:border-ink disabled:opacity-50"
          >
            Vorschlagen
          </button>
        </div>
        {suggestState.notice && (
          <p className="mt-2 text-sm text-green-800">{suggestState.notice}</p>
        )}
        {suggestState.error && <p className="mt-2 text-sm text-red-700">{suggestState.error}</p>}
      </form>
    </div>
  )
}
