'use client'

import { useActionState } from 'react'
import Link from 'next/link'
import { requestLoginAction, type ActionState } from '@/lib/actions'

const initial: ActionState = {}

export default function LoginPage() {
  const [state, action, pending] = useActionState(requestLoginAction, initial)

  return (
    <div className="mx-auto max-w-md">
      <h1 className="text-2xl font-bold tracking-tight">Anmelden</h1>
      <p className="mt-2 text-sm text-muted">
        Kein Passwort. Du bekommst einen Link per E-Mail und bist drin.
      </p>

      <form action={action} className="mt-6 space-y-4 rounded-2xl border border-line bg-surface p-5">
        <div>
          <label htmlFor="email" className="block text-sm font-medium">
            E-Mail-Adresse
          </label>
          <input
            id="email"
            name="email"
            type="email"
            required
            autoComplete="email"
            placeholder="du@beispiel.de"
            className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 outline-none focus:border-ink"
          />
        </div>

        {state.error && (
          <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{state.error}</p>
        )}
        {state.notice && (
          <p className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800">{state.notice}</p>
        )}

        {state.devLink && (
          <div className="rounded-lg border border-dashed border-amber-400 bg-amber-50 p-3 text-sm">
            <p className="font-medium text-amber-900">Entwicklungsmodus</p>
            <p className="mt-1 text-amber-800">
              Es wird noch keine E-Mail versendet. Der Versanddienst ist ein offener Punkt.
              Hier ist dein Link:
            </p>
            <Link href={state.devLink} className="mt-2 block break-all font-medium underline">
              {state.devLink}
            </Link>
          </div>
        )}

        <button
          type="submit"
          disabled={pending}
          className="w-full rounded-lg bg-brand px-4 py-2.5 font-medium text-white transition hover:bg-brand-dark disabled:opacity-50"
        >
          {pending ? 'Moment …' : 'Anmeldelink schicken'}
        </button>

        <p className="text-xs text-muted">
          Mit der Anmeldung akzeptierst du die{' '}
          <Link href="/nutzungsbedingungen" className="underline">
            Nutzungsbedingungen
          </Link>{' '}
          und die{' '}
          <Link href="/datenschutz" className="underline">
            Datenschutzerklärung
          </Link>
          .
        </p>

        <p className="text-xs text-muted">
          Anmeldung mit Apple und Google fehlt noch. Beide sind vorgesehen, ändern aber nichts
          an deinem Konto.
        </p>
      </form>
    </div>
  )
}
