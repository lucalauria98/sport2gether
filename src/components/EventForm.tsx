'use client'

import { useActionState } from 'react'
import Link from 'next/link'
import { createEventAction, type ActionState } from '@/lib/actions'
import { ACTIVITIES } from '@/lib/activities'
import { formatShort } from '@/lib/format'

const initial: ActionState = {}

const field =
  'mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 outline-none focus:border-ink'

export default function EventForm({
  placeId,
  placeName,
  defaultStart,
  defaultActivity = '',
}: {
  placeId: string
  placeName: string
  defaultStart: string
  /** Vorbelegt, wenn man auf der Karte eine Sportart gewaehlt hat. */
  defaultActivity?: string
}) {
  const [state, action, pending] = useActionState(createEventAction, initial)
  const v = state.values ?? {}
  const hasConflicts = (state.conflicts?.length ?? 0) > 0

  return (
    <form action={action} className="space-y-5">
      <input type="hidden" name="place_id" value={placeId} />

      {/*
        Konfliktanzeige statt Sperre (KONZEPT.md E14, Leitsatz L1 und L2).
        Es wird nichts verhindert. Der Hinweis zielt aufs Zusammentun.
      */}
      {hasConflicts && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-4">
          <p className="font-semibold text-amber-900">Hier ist zu der Zeit schon etwas los.</p>
          <p className="mt-1 text-sm text-amber-800">
            Schließ dich an, dann seid ihr mehr. Oder leg trotzdem deinen eigenen Termin an,
            der Platz gehört niemandem.
          </p>

          <ul className="mt-3 space-y-2">
            {state.conflicts!.map((c) => (
              <li key={c.id}>
                <Link
                  href={`/events/${c.id}`}
                  className="block rounded-lg border border-amber-200 bg-surface px-3 py-2 text-sm transition hover:border-amber-400"
                >
                  <span className="font-medium">{c.title?.trim() || c.activity}</span>
                  <span className="text-muted"> · {formatShort(c.starts_at)}</span>
                  <span className="ml-1 text-brand">→ ansehen und zusagen</span>
                </Link>
              </li>
            ))}
          </ul>

          <button
            type="submit"
            name="force"
            value="1"
            disabled={pending}
            className="mt-3 rounded-lg border border-amber-400 px-3 py-2 text-sm font-medium text-amber-900 transition hover:bg-amber-100 disabled:opacity-50"
          >
            Trotzdem eigenen Termin anlegen
          </button>
        </div>
      )}

      {state.error && (
        <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{state.error}</p>
      )}

      <div className="rounded-2xl border border-line bg-surface p-5">
        <p className="text-sm text-muted">Ort</p>
        <p className="font-semibold">{placeName}</p>
      </div>

      <div className="space-y-4 rounded-2xl border border-line bg-surface p-5">
        <div>
          <label htmlFor="activity" className="block text-sm font-medium">
            Was macht ihr?
          </label>
          <input
            id="activity"
            name="activity"
            required
            list="aktivitaeten"
            defaultValue={v.activity ?? defaultActivity}
            placeholder="Fußball, Yoga, Bierpong …"
            className={field}
          />
          <datalist id="aktivitaeten">
            {ACTIVITIES.map((a) => (
              <option key={a.key} value={a.label} />
            ))}
          </datalist>
          <p className="mt-1 text-xs text-muted">
            Frei wählbar. Yoga auf dem Fußballplatz ist ausdrücklich erlaubt.
          </p>
        </div>

        <div>
          <label htmlFor="title" className="block text-sm font-medium">
            Überschrift <span className="font-normal text-muted">(freiwillig)</span>
          </label>
          <input
            id="title"
            name="title"
            defaultValue={v.title ?? ''}
            placeholder="5 gegen 5, wir brauchen noch Leute"
            className={field}
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="starts_at" className="block text-sm font-medium">
              Wann?
            </label>
            <input
              id="starts_at"
              name="starts_at"
              type="datetime-local"
              required
              defaultValue={v.starts_at ?? defaultStart}
              className={field}
            />
          </div>
          <div>
            <label htmlFor="duration_min" className="block text-sm font-medium">
              Wie lange?
            </label>
            <select
              id="duration_min"
              name="duration_min"
              defaultValue={v.duration_min ?? '90'}
              className={field}
            >
              <option value="45">45 Minuten</option>
              <option value="60">1 Stunde</option>
              <option value="90">1,5 Stunden</option>
              <option value="120">2 Stunden</option>
              <option value="180">3 Stunden</option>
            </select>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="max_participants" className="block text-sm font-medium">
              Höchstens <span className="font-normal text-muted">(freiwillig)</span>
            </label>
            <input
              id="max_participants"
              name="max_participants"
              type="number"
              min={2}
              max={200}
              defaultValue={v.max_participants ?? ''}
              placeholder="z. B. 10"
              className={field}
            />
            <p className="mt-1 text-xs text-muted">
              Ist es voll, kommen weitere auf die Warteliste und rücken automatisch nach.
            </p>
          </div>
          <div>
            <label htmlFor="min_participants" className="block text-sm font-medium">
              Wunschzahl <span className="font-normal text-muted">(freiwillig)</span>
            </label>
            <input
              id="min_participants"
              name="min_participants"
              type="number"
              min={2}
              max={200}
              defaultValue={v.min_participants ?? ''}
              placeholder="z. B. 6"
              className={field}
            />
            <p className="mt-1 text-xs text-muted">
              Nur ein Ziel. Der Termin findet auch statt, wenn ihr weniger seid.
            </p>
          </div>
        </div>

        <div>
          <label htmlFor="description" className="block text-sm font-medium">
            Hinweise <span className="font-normal text-muted">(freiwillig)</span>
          </label>
          <textarea
            id="description"
            name="description"
            rows={3}
            defaultValue={v.description ?? ''}
            placeholder="Bringt helle und dunkle Trikots mit. Bälle sind da."
            className={field}
          />
        </div>

        <fieldset>
          <legend className="text-sm font-medium">Wer soll es sehen?</legend>
          <div className="mt-2 space-y-2 text-sm">
            <label className="flex items-start gap-2">
              <input
                type="radio"
                name="visibility"
                value="public"
                defaultChecked={(v.visibility ?? 'public') === 'public'}
                className="mt-1"
              />
              <span>
                <span className="font-medium">Öffentlich.</span>{' '}
                <span className="text-muted">
                  Steht auf der Karte, jeder kann zusagen. So findest du neue Leute.
                </span>
              </span>
            </label>
            <label className="flex items-start gap-2">
              <input
                type="radio"
                name="visibility"
                value="link"
                defaultChecked={v.visibility === 'link'}
                className="mt-1"
              />
              <span>
                <span className="font-medium">Nur per Link.</span>{' '}
                <span className="text-muted">
                  Steht nirgends. Du teilst den Link, etwa in deiner WhatsApp-Gruppe.
                </span>
              </span>
            </label>
          </div>
        </fieldset>
      </div>

      <button
        type="submit"
        disabled={pending}
        className="w-full rounded-lg bg-brand px-4 py-2.5 font-medium text-white transition hover:bg-brand-dark disabled:opacity-50 sm:w-auto"
      >
        {pending ? 'Moment …' : hasConflicts ? 'Zeit ändern und prüfen' : 'Termin anlegen'}
      </button>
    </form>
  )
}
