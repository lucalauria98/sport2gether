import Link from 'next/link'
import { notFound } from 'next/navigation'
import EventForm from '@/components/EventForm'
import PlacePicker from '@/components/PlacePicker'
import { getPlace } from '@/lib/places'
import { currentUser } from '@/lib/auth'
import { toLocalInputValue } from '@/lib/format'

export const dynamic = 'force-dynamic'

export const metadata = { title: 'Termin anlegen' }

export default async function NewEventPage({
  searchParams,
}: {
  searchParams: Promise<{ place?: string; activity?: string }>
}) {
  const { place: placeId, activity } = await searchParams
  const user = await currentUser()

  if (!user) {
    return (
      <div className="mx-auto max-w-md text-center">
        <h1 className="text-2xl font-bold tracking-tight">Kurz anmelden</h1>
        <p className="mt-2 text-muted">
          Ansehen kannst du alles ohne Konto. Zum Anlegen eines Termins brauchen wir eine
          E-Mail-Adresse, damit wir dich erreichen, wenn sich etwas ändert.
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

  // Ohne Ort: erst per Suche einen waehlen.
  if (!placeId) {
    return (
      <div className="mx-auto max-w-2xl space-y-5">
        <div>
          <Link href="/" className="text-sm text-muted hover:text-ink">
            ← zur Karte
          </Link>
          <h1 className="mt-2 text-2xl font-bold tracking-tight">Termin anlegen</h1>
          <p className="mt-2 text-muted">
            Wo soll es stattfinden? Such den Platz nach Name oder Straße. Oder tipp auf der
            Karte einen Punkt an.
          </p>
        </div>
        <PlacePicker activity={activity} />
        <p className="text-sm text-muted">
          Fehlt der Ort?{' '}
          <Link href="/orte/neu" className="underline">
            Trag ihn ein.
          </Link>
        </p>
      </div>
    )
  }

  const place = await getPlace(placeId)
  if (!place) notFound()

  // Sinnvoller Vorschlag: morgen um 18 Uhr.
  const suggestion = new Date()
  suggestion.setDate(suggestion.getDate() + 1)
  suggestion.setHours(18, 0, 0, 0)

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div>
        <Link href={`/orte/${place.id}`} className="text-sm text-muted hover:text-ink">
          ← {place.name}
        </Link>
        <h1 className="mt-2 text-2xl font-bold tracking-tight">Termin anlegen</h1>
      </div>

      <EventForm
        placeId={place.id}
        placeName={place.name}
        defaultStart={toLocalInputValue(suggestion)}
        defaultActivity={activity ?? ''}
      />
    </div>
  )
}
