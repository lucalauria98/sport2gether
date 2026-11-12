import Link from 'next/link'
import { redirect } from 'next/navigation'
import DeleteAccountForm from '@/components/DeleteAccountForm'
import ProfileForm from '@/components/ProfileForm'
import RadiusSubscriptionForm from '@/components/RadiusSubscriptionForm'
import { Card, Empty, EventCard, Heading } from '@/components/ui'
import { currentUser } from '@/lib/auth'
import { query } from '@/lib/db'
import type { EventWithPlace } from '@/lib/events'
import { followers, following } from '@/lib/follows'
import { listSubscriptions } from '@/lib/subscriptions'
import { unreadCount } from '@/lib/notify'
import { activityLabel } from '@/lib/activities'
import { deleteSubscriptionAction, unfollowUserAction } from '@/lib/actions'
import { APP_NAME } from '@/lib/brand'

export const dynamic = 'force-dynamic'

export const metadata = { title: 'Dein Profil' }

export default async function ProfilePage({
  searchParams,
}: {
  searchParams: Promise<{ willkommen?: string }>
}) {
  const { willkommen } = await searchParams
  const user = await currentUser()
  if (!user) redirect('/anmelden')

  const [mine, iFollow, myFollowers, subs, unread] = await Promise.all([
    query<EventWithPlace>(
      `select e.*, p.name as place_name, p.lat as place_lat, p.lon as place_lon,
              coalesce(u.display_name, 'Gelöschtes Konto') as creator_name
         from event e
         join place p on p.id = e.place_id
         left join app_user u on u.id = e.creator_id
         left join rsvp r on r.event_id = e.id and r.user_id = $1
        where ((r.user_id = $1 and r.status <> 'out') or e.creator_id = $1)
          and e.starts_at > now() - interval '1 day'
        order by e.starts_at`,
      [user.id],
    ),
    following(user.id),
    followers(user.id),
    listSubscriptions(user.id),
    unreadCount(user.id),
  ])

  const placeSubs = subs.filter((s) => s.place_id)
  const radiusSubs = subs.filter((s) => !s.place_id)

  return (
    <div className="mx-auto max-w-2xl space-y-8">
      {willkommen && (
        <div className="rounded-xl border border-green-200 bg-green-50 p-4 text-sm text-green-900">
          <p className="font-semibold">Willkommen bei {APP_NAME}.</p>
          <p className="mt-1">Setz kurz deinen Namen, dann wissen die anderen, wer da mitspielt.</p>
        </div>
      )}

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Dein Profil</h1>
          <p className="mt-1 text-sm text-muted">Angemeldet als {user.email}</p>
        </div>
        <div className="flex gap-2 text-sm">
          <Link
            href="/benachrichtigungen"
            className="rounded-lg border border-line px-3 py-1.5 transition hover:border-ink"
          >
            Posteingang{unread > 0 && <span className="ml-1 font-semibold text-brand">{unread}</span>}
          </Link>
          <Link
            href={`/nutzer/${user.id}`}
            className="rounded-lg border border-line px-3 py-1.5 transition hover:border-ink"
          >
            So sehen dich andere
          </Link>
        </div>
      </div>

      <ProfileForm displayName={user.display_name} bio={user.bio} sports={user.sports} />

      <section>
        <Heading>Du folgst</Heading>
        {iFollow.length === 0 ? (
          <Empty>
            Noch niemandem. Auf der Seite eines Termins kannst du Mitspieler antippen und ihnen
            folgen. Dann erfährst du, wenn sie einen Termin anlegen oder zusagen.
          </Empty>
        ) : (
          <ul className="space-y-2">
            {iFollow.map((p) => (
              <li
                key={p.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-line bg-surface px-4 py-2"
              >
                <Link href={`/nutzer/${p.id}`} className="min-w-0">
                  <span className="block truncate font-medium">{p.display_name}</span>
                  <span className="block truncate text-xs text-muted">
                    {p.sports.slice(0, 4).map(activityLabel).join(', ')}
                  </span>
                </Link>
                <form action={unfollowUserAction}>
                  <input type="hidden" name="user_id" value={p.id} />
                  <button type="submit" className="text-xs text-muted underline">
                    entfolgen
                  </button>
                </form>
              </li>
            ))}
          </ul>
        )}
        {myFollowers.length > 0 && (
          <p className="mt-3 text-sm text-muted">
            Dir folgen:{' '}
            {myFollowers.map((p, i) => (
              <span key={p.id}>
                {i > 0 && ', '}
                <Link href={`/nutzer/${p.id}`} className="underline">
                  {p.display_name}
                </Link>
              </span>
            ))}
          </p>
        )}
      </section>

      <section>
        <Heading>Orte, denen du folgst</Heading>
        {placeSubs.length === 0 ? (
          <Empty>
            Noch keinem. Auf jeder Ortsseite gibt es "Folgen". Dann landet jeder neue Termin dort
            in deinem Posteingang.
          </Empty>
        ) : (
          <ul className="space-y-2">
            {placeSubs.map((s) => (
              <li
                key={s.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-line bg-surface px-4 py-2"
              >
                <Link href={`/orte/${s.place_id}`} className="truncate font-medium">
                  {s.place_name}
                </Link>
                <form action={deleteSubscriptionAction}>
                  <input type="hidden" name="id" value={s.id} />
                  <button type="submit" className="text-xs text-muted underline">
                    entfolgen
                  </button>
                </form>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <Heading>Umkreis-Abos</Heading>
        <p className="mb-3 text-sm text-muted">
          "Fußball im Umkreis von 3 km." Beliebig viele, einzeln abschaltbar. Jeder passende neue
          Termin landet im Posteingang.
        </p>
        {radiusSubs.length > 0 && (
          <ul className="mb-3 space-y-2">
            {radiusSubs.map((s) => (
              <li
                key={s.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-line bg-surface px-4 py-2 text-sm"
              >
                <span>
                  <span className="font-medium">
                    {s.label ? `${s.label}: ` : ''}
                    {(s.radius_m ?? 0) / 1000} km Umkreis
                  </span>
                  <span className="text-muted">
                    {' '}
                    · {s.activities.length === 0 ? 'alle Aktivitäten' : s.activities.map(activityLabel).join(', ')}
                  </span>
                </span>
                <form action={deleteSubscriptionAction}>
                  <input type="hidden" name="id" value={s.id} />
                  <button type="submit" className="text-xs text-muted underline">
                    löschen
                  </button>
                </form>
              </li>
            ))}
          </ul>
        )}
        <Card>
          <details open={radiusSubs.length === 0}>
            <summary className="cursor-pointer text-sm font-medium">Neues Umkreis-Abo</summary>
            <div className="mt-3">
              <RadiusSubscriptionForm />
            </div>
          </details>
        </Card>
      </section>

      <section>
        <Heading>Deine Termine</Heading>
        {mine.length === 0 ? (
          <Empty>
            Noch nichts geplant.{' '}
            <Link href="/" className="underline">
              Such dir einen Platz auf der Karte.
            </Link>
          </Empty>
        ) : (
          <div className="space-y-3">
            {mine.map((e) => (
              <EventCard key={e.id} event={e} />
            ))}
          </div>
        )}
      </section>

      <section>
        <Heading>Deine Daten</Heading>
        <Card>
          <p className="text-sm text-muted">
            Alles, was wir über dich gespeichert haben, als Datei: Profil, Termine, Orte, Zusagen,
            Kommentare, Abos, Folgen und Benachrichtigungen.
          </p>
          <a
            href="/profil/daten"
            download
            className="mt-3 inline-block rounded-lg border border-line px-3 py-1.5 text-sm transition hover:border-ink"
          >
            Meine Daten herunterladen
          </a>
          <details className="mt-6">
            <summary className="cursor-pointer text-sm font-medium text-red-700">
              Konto löschen
            </summary>
            <div className="mt-3">
              <DeleteAccountForm email={user.email} />
            </div>
          </details>
        </Card>
      </section>
    </div>
  )
}
