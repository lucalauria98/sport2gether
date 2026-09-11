import Link from 'next/link'
import PlaceForm from '@/components/PlaceForm'
import { currentUser } from '@/lib/auth'

export const dynamic = 'force-dynamic'

export const metadata = { title: 'Ort eintragen' }

export default async function NewPlacePage() {
  const user = await currentUser()

  if (!user) {
    return (
      <div className="mx-auto max-w-md text-center">
        <h1 className="text-2xl font-bold tracking-tight">Kurz anmelden</h1>
        <p className="mt-2 text-muted">
          Zum Eintragen eines Ortes brauchst du ein Konto. Ansehen kannst du alles ohne.
        </p>
        <Link
          href="/anmelden"
          className="mt-5 inline-block rounded-lg bg-brand px-4 py-2.5 font-medium text-white transition hover:bg-brand-dark"
        >
          Anmelden
        </Link>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div>
        <Link href="/" className="text-sm text-muted hover:text-ink">
          ← zur Karte
        </Link>
        <h1 className="mt-2 text-2xl font-bold tracking-tight">Ort eintragen</h1>
        <p className="mt-2 text-muted">
          Nicht jeder Platz steht in OpenStreetMap. Eine Wiese, eine Stelle am Fluss zum
          Schwimmen, ein Hinterhof mit Korb: trag ihn ein, dann kann man sich dort verabreden.
        </p>
      </div>

      <PlaceForm />
    </div>
  )
}
