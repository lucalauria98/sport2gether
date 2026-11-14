'use client'

import { useActionState } from 'react'
import { deleteAccountAction, type ActionState } from '@/lib/actions'

const initial: ActionState = {}

export default function DeleteAccountForm({ email }: { email: string }) {
  const [state, action, pending] = useActionState(deleteAccountAction, initial)
  return (
    <form action={action} className="space-y-3">
      <p className="text-sm text-muted">
        Dein Konto und alles, was nur dir gehört (Zusagen, Abos, Folgen, Posteingang), wird
        endgültig gelöscht. Deine künftigen Termine werden abgesagt und alle, die zugesagt haben,
        erfahren davon. Deine Kommentare bleiben stehen, erscheinen aber als „Gelöschtes Konto“.
        Das lässt sich nicht rückgängig machen.
      </p>
      <label htmlFor="confirm_email" className="block text-sm font-medium">
        Zur Bestätigung deine E-Mail-Adresse eintippen ({email})
      </label>
      <input
        id="confirm_email"
        name="confirm_email"
        type="email"
        required
        autoComplete="off"
        className="w-full rounded-lg border border-line bg-surface px-3 py-2 outline-none focus:border-ink"
      />
      {state.error && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {state.error}
        </p>
      )}
      <button
        type="submit"
        disabled={pending}
        className="rounded-lg bg-red-700 px-4 py-2.5 font-medium text-white transition hover:bg-red-800 disabled:opacity-50"
      >
        {pending ? 'Moment …' : 'Konto endgültig löschen'}
      </button>
    </form>
  )
}
