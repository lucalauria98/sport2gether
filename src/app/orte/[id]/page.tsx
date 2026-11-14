import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import ActionForm from '@/components/ActionForm'
import PlaceMap from '@/components/PlaceMap'
import PlaceFeaturesEditor from '@/components/PlaceFeaturesEditor'
import { Card, EventCard, Empty, FeatureBadges, Heading } from '@/components/ui'
import { getPlace, memberCount } from '@/lib/places'
import { upcomingAtPlace, pastAtPlace, counts } from '@/lib/events'
import { currentUser } from '@/lib/auth'
import { isFollowingPlace, placeFollowerCount } from '@/lib/subscriptions'
import {
  colorForFeatures,
  featureLabel,
  describeDetails,
  detailNotes,
  ACCESS_LEVELS,
} from '@/lib/activities'
import {
  trackOutboundAction,
  reportAction,
  followPlaceAction,
  unfollowPlaceAction,
} from '@/lib/actions'
import { APP_NAME } from '@/lib/brand'
import { maybeRefreshSeries } from '@/lib/series'

export const dynamic = 'force-dynamic'

type Props = {
  params: Promise<{ id: string }>
  searchParams: Promise<{ sport?: string }>
}

/**
 * Oeffentlich lesbare Ortsseite mit fester Adresse.
 *
 * Das ist das Ziel der QR-Codes am Platz (KONZEPT.md E17) und gleichzeitig die
 * Seite, die Suchmaschinen finden sollen (Leitsatz L5). Sie muss deshalb ohne
 * Anmeldung etwas wert sein.
 */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params
  const place = await getPlace(id)
  if (!place) return { title: 'Ort nicht gefunden' }

  const what = place.features.map(featureLabel).join(', ')
  return {
    title: place.name,
    description: what
      ? `${place.name}: ${what}. Finde heraus, was hier los ist, und verabrede dich.`
      : `${place.name}. Finde heraus, was hier los ist, und verabrede dich.`,
  }
}

export default async function PlacePage({ params, searchParams }: Props) {
  // Serientermine nebenbei nachziehen (E13), hoechstens alle zehn Minuten
  maybeRefreshSeries()
  const { id } = await params
  const { sport } = await searchParams
  const place = await getPlace(id)
  if (!place) notFound()

  const chosen = sport && place.features.includes(sport) ? sport : null
  const chosenLabel = chosen ? featureLabel(chosen) : null

  const [upcoming, past, user, members, followerCount] = await Promise.all([
    upcomingAtPlace(place.id),
    pastAtPlace(place.id),
    currentUser(),
    memberCount(place.id),
    placeFollowerCount(place.id),
  ])
  const following = user ? await isFollowingPlace(user.id, place.id) : false

  const withCounts = await Promise.all(
    upcoming.map(async (e) => ({ event: e, going: await counts(e.id) })),
  )

  const details = describeDetails(place.details ?? {})
  const notes = detailNotes(place.details ?? {})

  return (
    <div className="space-y-6">
      <div>
        <Link href="/" className="text-sm text-muted hover:text-ink">
          ← zur Karte
        </Link>
        <h1 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">{place.name}</h1>
        {place.street && !place.name.includes(place.street) && (
          <p className="text-sm text-muted">{place.street}</p>
        )}
        <div className="mt-3">
          <FeatureBadges keys={place.features} counts={place.feature_counts ?? {}} />
        </div>

        {/*
          Ein Klick auf die Anlage, dann die Sportart. Wer auf der Karte den
          einzelnen Platz angetippt hat, kommt mit vorgewaehlter Sportart an.
        */}
        {place.features.length > 0 && (
          <div className="mt-4">
            <p className="text-xs font-semibold tracking-wide text-muted uppercase">
              Hier verabreden für
            </p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {place.features.map((k) => {
                const label = featureLabel(k)
                const on = k === chosen
                return (
                  <Link
                    key={k}
                    href={`/events/neu?place=${place.id}&activity=${encodeURIComponent(label)}`}
                    className={
                      'rounded-full border px-3 py-1 text-sm transition ' +
                      (on
                        ? 'border-transparent bg-brand text-white'
                        : 'border-line bg-surface hover:border-ink')
                    }
                  >
                    {label}
                  </Link>
                )
              })}
            </div>
            {chosenLabel && (
              <p className="mt-2 text-sm text-muted">
                Du hast {chosenLabel} gewählt. Ein Tipp auf den Knopf legt den Termin dafür an.
              </p>
            )}
          </div>
        )}
      </div>

      {place.access_level !== 'public' && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          <p className="font-semibold">
            {ACCESS_LEVELS.find((a) => a.key === place.access_level)?.label ?? 'Eingeschränkt'}
          </p>
          <p className="mt-1">
            {ACCESS_LEVELS.find((a) => a.key === place.access_level)?.hint}. Frag im Zweifel vorher
            nach, ob ihr dort spielen dürft.
          </p>
        </div>
      )}

      {place.description && <p className="max-w-2xl text-muted">{place.description}</p>}
      {notes.map((n) => (
        <p key={n} className="max-w-2xl text-muted">
          {n}
        </p>
      ))}

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="space-y-6">
          <div>
            <div className="mb-3 flex items-center justify-between">
              <Heading>Als Nächstes hier</Heading>
              <Link
                href={
                  chosenLabel
                    ? `/events/neu?place=${place.id}&activity=${encodeURIComponent(chosenLabel)}`
                    : `/events/neu?place=${place.id}`
                }
                className="rounded-lg bg-brand px-3 py-1.5 text-sm font-medium text-white transition hover:bg-brand-dark"
              >
                {chosenLabel ? `${chosenLabel} verabreden` : 'Termin anlegen'}
              </Link>
            </div>

            {withCounts.length === 0 ? (
              <Empty>
                Hier ist noch nichts geplant. Leg den ersten Termin an, dann sehen andere ihn
                auf der Karte.
              </Empty>
            ) : (
              <div className="space-y-3">
                {withCounts.map(({ event, going }) => (
                  <EventCard key={event.id} event={event} going={going} showPlace={false} />
                ))}
              </div>
            )}
          </div>

          {past.length > 0 && (
            <div>
              <Heading>Was hier schon lief</Heading>
              <div className="space-y-3">
                {past.map((e) => (
                  <EventCard key={e.id} event={e} showPlace={false} />
                ))}
              </div>
            </div>
          )}
        </div>

        <aside className="space-y-4">
          {/* Orten folgen (KONZEPT.md E8): jeder neue Termin hier landet im Posteingang. */}
          <Card className="text-sm">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="font-medium">Diesem Ort folgen</p>
                <p className="mt-0.5 text-xs text-muted">
                  {followerCount === 0
                    ? 'Noch niemand folgt. Du erfährst von jedem neuen Termin hier.'
                    : `${followerCount} ${followerCount === 1 ? 'Person folgt' : 'Personen folgen'} diesem Ort.`}
                </p>
              </div>
              {user ? (
                <form action={following ? unfollowPlaceAction : followPlaceAction}>
                  <input type="hidden" name="place_id" value={place.id} />
                  <button
                    type="submit"
                    className={
                      'shrink-0 rounded-lg px-3 py-1.5 font-medium transition ' +
                      (following
                        ? 'border border-line hover:border-ink'
                        : 'bg-brand text-white hover:bg-brand-dark')
                    }
                  >
                    {following ? 'Folge ich' : 'Folgen'}
                  </button>
                </form>
              ) : (
                <Link
                  href="/anmelden"
                  className="shrink-0 rounded-lg bg-brand px-3 py-1.5 font-medium text-white transition hover:bg-brand-dark"
                >
                  Folgen
                </Link>
              )}
            </div>
          </Card>

          <PlaceMap lat={place.lat} lon={place.lon} color={colorForFeatures(place.features)} />

          <Card className="text-sm">
            <p className="font-medium">Hinkommen</p>
            <a
              className="mt-1 inline-block text-brand underline"
              href={`https://www.openstreetmap.org/?mlat=${place.lat}&mlon=${place.lon}#map=17/${place.lat}/${place.lon}`}
              target="_blank"
              rel="noreferrer"
            >
              In OpenStreetMap öffnen
            </a>
            <p className="mt-3 text-xs text-muted">
              {place.source !== 'osm'
                ? 'Von einem Nutzer eingetragen.'
                : members > 1
                  ? `Aus OpenStreetMap übernommen, zusammengefasst aus ${members} Einzelobjekten.`
                  : 'Aus OpenStreetMap übernommen.'}
            </p>
          </Card>

          {details.length > 0 && (
            <Card className="text-sm">
              <p className="font-medium">Details</p>
              <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
                {details.map((d) => (
                  <div key={d.label} className="contents">
                    <dt className="text-muted">{d.label}</dt>
                    <dd>{d.value}</dd>
                  </div>
                ))}
              </dl>
              <p className="mt-3 text-xs text-muted">Angaben aus OpenStreetMap, ohne Gewähr.</p>
            </Card>
          )}

          {place.is_paid && (
            <Card className="text-sm">
              <p className="font-medium">Dieser Platz kostet Geld</p>
              <p className="mt-1 text-muted">
                Gebucht wird beim Betreiber. In {APP_NAME} kannst du hier noch nicht buchen.
              </p>
              {place.operator_url ? (
                // Klick wird gezaehlt. Pflicht laut KONZEPT.md E5.
                <form action={trackOutboundAction} className="mt-3">
                  <input type="hidden" name="place_id" value={place.id} />
                  <button
                    type="submit"
                    className="rounded-lg border border-line px-3 py-1.5 font-medium transition hover:border-ink"
                  >
                    Zum Betreiber →
                  </button>
                </form>
              ) : (
                <p className="mt-2 text-xs text-muted">Kein Link zum Betreiber hinterlegt.</p>
              )}
            </Card>
          )}

          <Card className="text-sm">
            <details>
              <summary className="cursor-pointer font-medium">Stimmt die Ausstattung nicht?</summary>
              <p className="mt-2 text-xs text-muted">
                Was steht hier wirklich? Nicht, was du hier machen willst. Deine Korrektur gilt
                sofort für alle und bleibt beim nächsten Datenabgleich erhalten.
              </p>
              {user ? (
                <div className="mt-3">
                  <PlaceFeaturesEditor
                    placeId={place.id}
                    features={place.features}
                    counts={place.feature_counts ?? {}}
                  />
                </div>
              ) : (
                <p className="mt-3">
                  <Link href="/anmelden" className="underline">
                    Anmelden
                  </Link>{' '}
                  zum Korrigieren.
                </p>
              )}
              {place.osm_type && place.osm_id && (
                <p className="mt-3 border-t border-line pt-3 text-xs text-muted">
                  Der Fehler steckt vermutlich in OpenStreetMap selbst. Wer dort ein Konto hat,
                  kann ihn für alle Karten der Welt beheben:{' '}
                  <a
                    className="underline"
                    href={`https://www.openstreetmap.org/${place.osm_type}/${place.osm_id}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Objekt in OpenStreetMap öffnen
                  </a>
                  .
                </p>
              )}
            </details>
          </Card>

          <Card className="text-sm">
            <details>
              <summary className="cursor-pointer text-muted">Diesen Ort melden</summary>
              <ActionForm action={reportAction} className="mt-3 space-y-2">
                <input type="hidden" name="target_type" value="place" />
                <input type="hidden" name="target_id" value={place.id} />
                <textarea
                  name="reason"
                  required
                  rows={3}
                  placeholder="Gibt es diesen Platz nicht, oder stimmt etwas nicht?"
                  className="w-full rounded-lg border border-line px-3 py-2 text-sm outline-none focus:border-ink"
                />
                <button
                  type="submit"
                  className="rounded-lg border border-line px-3 py-1.5 text-sm transition hover:border-ink"
                >
                  Melden
                </button>
              </ActionForm>
            </details>
          </Card>
        </aside>
      </div>
    </div>
  )
}
