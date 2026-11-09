'use client'

import { useActionState } from 'react'
import type { ActionState } from '@/lib/actions'

const initial: ActionState = {}

/**
 * Formular mit Rueckmeldung, fuer Kommentare und Meldungen. Zeigt Fehler
 * (zum Beispiel eine erreichte Grenze) und Hinweise unter dem Formular an.
 */
export default function ActionForm({
  action,
  className,
  children,
}: {
  action: (prev: ActionState, form: FormData) => Promise<ActionState>
  className?: string
  children: React.ReactNode
}) {
  const [state, formAction, pending] = useActionState(action, initial)
  return (
    <form action={formAction} className={className} aria-busy={pending}>
      {children}
      {state.error && (
        <p role="alert" className="text-sm text-red-700">
          {state.error}
        </p>
      )}
      {state.notice && <p className="text-sm text-muted">{state.notice}</p>}
    </form>
  )
}
