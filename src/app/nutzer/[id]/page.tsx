import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Card, Empty, EventCard, Heading } from '@/components/ui'
import { currentUser } from '@/lib/auth'
import { query, queryOne } from '@/lib/db'
import type { EventWithPlace } from '@/lib/events'
import { followCounts, isFollowing } from '@/lib/follows'
import { ACTIVITIES } from '@/lib/activities'
import ActionForm from '@/components/ActionForm'
import { followUserAction, unfollowUserAction, reportAction } from '@/lib/actions'

export const dynamic = 'force-dynamic'

type Props = { params: Promise<{ id: string }> }

type PublicUser = {
  id: string
  display_name: string
  bio: string | null
  sports: string[]
  created_at: Date
}

async function loadUser(id: string): Promise<PublicUser | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null
  return queryOne<PublicUser>(
    `select id, display_name, bio, sports, created_at
       from app_user where id = $1 and blocked_at is null`,
    [id],
  )
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params
  const u = await loadUser(id)
  return { title: u ? u.display_name : 'Profil' }
}

/**
 * Oeffentliches Profil (KONZEPT.md E15): Name, Sportarten, Text, und was die
 * Person demnaechst vorhat. Keine Bewertungen, keine Spielstaerke. Dazu
 * "Folgen", damit man erfaehrt, wenn die Person etwas anlegt oder zusagt.
 */
export default async function PublicProfilePage({ params }: Props) {
  const { id } = await params
  const [u, me] = await Promise.all([loadUser(id), currentUser()])
  if (!u) notFound()

  const [counts, followingHim, upcoming, pastCount] = await Promise.all([
    followCounts(u.id),
    me && me.id !== u.id ? isFollowing(me.id, u.id) : Promise.resolve(false),
    query<EventWithPlace>(
      `select distinct e.*, p.name as place_name, p.lat as place_lat, p.lon as place_lon,
              coalesce(c.display_name, 'Gelöschtes Konto') as creator_name
         from event e
         join place p on p.id = e.place_id
         left join app_user c on c.id = e.creator_id
         left join rsvp r on r.event_id = e.id and r.user_id = $1 and r.status = 'in'
        where e.visibility = 'public' and e.status = 'active'
          and e.starts_at > now() - interval '3 hours'
          and (e.creator_id = $1 or r.user_id is not null)
        order by e.starts_at
        limit 12`,
      [u.id],
    ),
    queryOne<{ n: number }>(
      `select count(distinct e.id)::int as n
         from event e
         left join rsvp r on r.event_id = e.id and r.user_id = $1 and r.status = 'in'
        where e.visibility = 'public' and e.starts_at <= now()
          and (e.creator_id = $1 or r.user_id is not null)`,
      [u.id],
    ),
  ])

  const sports = u.sports
    .map((k) => ACTIVITIES.find((a) => a.key === k))
    .filter((a): a is (typeof ACTIVITIES)[number] => Boolean(a))

  const isMe = me?.id === u.id
  const since = new Date(u.created_at).toLocaleDateString('de-DE', {
    month: 'long',
    year: 'numeric',
  })

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{u.display_name}</h1>
          <p className="mt-1 text-sm text-muted">
            Dabei seit {since} · {counts.followers}{' '}
            {counts.followers === 1 ? 'Person folgt' : 'Personen folgen'} · folgt{' '}
            {counts.following}
            {pastCount && pastCount.n > 0 ? ` · ${pastCount.n} Termine mitgemacht` : ''}
          </p>
        </div>

        {isMe ? (
          <Link
            href="/profil"
            className="rounded-lg border border-line px-3 py-1.5 text-sm font-medium transition hover:border-ink"
          >
            Profil bearbeiten
          </Link>
        ) : me ? (
          <form action={followingHim ? unfollowUserAction : followUserAction}>
            <input type="hidden" name="user_id" value={u.id} />
            <button
              type="submit"
              className={
                'rounded-lg px-4 py-2 text-sm font-medium transition ' +
                (followingHim
                  ? 'border border-line hover:border-ink'
                  : 'bg-brand text-white hover:bg-brand-dark')
              }
            >
              {followingHim ? 'Folge ich' : 'Folgen'}
            </button>
          </form>
        ) : (
          <Link
            href="/anmelden"
            className="rounded-lg bg-brand px-4 py-2 text-sm font-medium text-white transition hover:bg-brand-dark"
          >
            Folgen
          </Link>
        )}
      </div>

      {(sports.length > 0 || u.bio) && (
        <Card>
          {sports.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {sports.map((a) => (
                <span
                  key={a.key}
                  className="rounded-full border border-line bg-canvas px-2.5 py-1 text-xs"
                >
                  {a.emoji} {a.label}
                </span>
              ))}
            </div>
          )}
          {u.bio && <p className={`${sports.length > 0 ? 'mt-3' : ''} whitespace-pre-line`}>{u.bio}</p>}
        </Card>
      )}

      {!isMe && me && (
        <p className="text-sm text-muted">
          Wenn du {u.display_name} folgst, erfährst du, sobald {u.display_name} einen Termin
          anlegt oder zusagt. {u.display_name} sieht, dass du folgst, sonst nichts.
        </p>
      )}

      <section>
        <Heading>{isMe ? 'Deine nächsten Termine' : `Wo ${u.display_name} demnächst ist`}</Heading>
        {upcoming.length === 0 ? (
          <Empty>Gerade nichts Öffentliches geplant.</Empty>
        ) : (
          <div className="space-y-3">
            {upcoming.map((e) => (
              <EventCard key={e.id} event={e} />
            ))}
          </div>
        )}
      </section>

      {!isMe && (
        <Card className="text-sm">
          <details>
            <summary className="cursor-pointer text-muted">Dieses Profil melden</summary>
            <ActionForm action={reportAction} className="mt-3 space-y-2">
              <input type="hidden" name="target_type" value="user" />
              <input type="hidden" name="target_id" value={u.id} />
              <textarea
                name="reason"
                required
                rows={3}
                placeholder="Was ist passiert?"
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
      )}
    </div>
  )
}
