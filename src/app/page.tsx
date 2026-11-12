import Link from 'next/link'
import MapView from '@/components/MapView'
import SearchBox from '@/components/SearchBox'
import { Card, EventCard, Empty, Heading } from '@/components/ui'
import { upcomingEvents, counts } from '@/lib/events'
import { countPlaces } from '@/lib/places'
import { currentUser } from '@/lib/auth'
import { featuresForActivity } from '@/lib/activities'
import { query } from '@/lib/db'
import { APP_NAME } from '@/lib/brand'
import { maybeRefreshSeries } from '@/lib/series'

export const dynamic = 'force-dynamic'

export default async function HomePage() {
  // Serientermine nebenbei nachziehen (E13), hoechstens alle zehn Minuten
  maybeRefreshSeries()
  const [events, placeCount, user, areas] = await Promise.all([
    upcomingEvents(12),
    countPlaces(),
    currentUser(),
    query<{ name: string }>('select name from import_area order by name'),
  ])

  // Voreinstellung des Kartenfilters: die Sportarten aus dem Profil.
  const profileFilter = user
    ? [...new Set(user.sports.flatMap((k) => featuresForActivity(k)))]
    : []

  const region =
    areas.length === 0
      ? 'in und um Solingen'
      : areas.length === 1
        ? `in ${areas[0]!.name}`
        : `in ${areas.length} Städten, von ${areas[0]!.name} bis ${areas[areas.length - 1]!.name}`
  const withCounts = await Promise.all(
    events.map(async (e) => ({ event: e, going: await counts(e.id) })),
  )

  return (
    <div className="space-y-8">
      <section>
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
          Nicht mehr allein trainieren.
        </h1>
        <p className="mt-2 max-w-2xl text-muted">
          {placeCount.toLocaleString('de-DE')} frei zugängliche Sportmöglichkeiten {region}.
          Such dir einen Platz, leg einen Termin an, und andere sagen zu.
        </p>
      </section>

      <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-center">
        <SearchBox />
        <Link
          href="/events/neu"
          className="rounded-xl bg-brand px-4 py-2.5 text-center font-medium text-white transition hover:bg-brand-dark"
        >
          Termin anlegen
        </Link>
      </div>

      <MapView
        initialFilter={profileFilter}
        filterSource={profileFilter.length > 0 ? 'profile' : 'none'}
      />

      <section>
        <Heading>Als Nächstes</Heading>
        {withCounts.length === 0 ? (
          <Empty>
            Noch ist nichts geplant. Such dir auf der Karte einen Platz und leg den ersten
            Termin an.
          </Empty>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {withCounts.map(({ event, going }) => (
              <EventCard key={event.id} event={event} going={going} />
            ))}
          </div>
        )}
      </section>

      <Card>
        <Heading>So funktioniert es</Heading>
        <ol className="grid gap-4 text-sm sm:grid-cols-3">
          <li>
            <p className="font-semibold">1. Platz finden</p>
            <p className="mt-1 text-muted">
              Auf der Karte siehst du Bolzplätze, Outdoor-Gyms, Tischtennisplatten und
              Spielplätze. Fehlt einer, trag ihn ein.
            </p>
          </li>
          <li>
            <p className="font-semibold">2. Termin anlegen</p>
            <p className="mt-1 text-muted">
              Sag, was du vorhast und wann. Ob Fußball auf dem Bolzplatz oder Yoga auf der
              Wiese, spielt keine Rolle.
            </p>
          </li>
          <li>
            <p className="font-semibold">3. Leute treffen</p>
            <p className="mt-1 text-muted">
              Andere sagen zu. Ist es voll, gibt es eine Warteliste, von der automatisch
              nachgerückt wird.
            </p>
          </li>
        </ol>
        <p className="mt-4 text-xs text-muted">
          Kein Platz wird reserviert. {APP_NAME} zeigt nur, was los ist. Wer zuerst da ist,
          spielt, und im Zweifel spielt man zusammen.
        </p>
        <Link
          href="/orte/neu"
          className="mt-4 inline-block rounded-lg bg-brand px-4 py-2 text-sm font-medium text-white transition hover:bg-brand-dark"
        >
          Fehlenden Ort eintragen
        </Link>
      </Card>
    </div>
  )
}
