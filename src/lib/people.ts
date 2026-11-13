import { eventSummary, isoDate } from './api-v1'
import type { User } from './auth'
import { query, queryOne } from './db'
import type { EventWithPlace } from './events'
import { followCounts, isFollowing } from './follows'
import { trustOf } from './trust'

/**
 * Personen in der App (KONZEPT.md E6, E15): Name, was sie demnaechst
 * vorhat, Folgen. Folgen sich zwei gegenseitig, sind sie "Freunde". Keine
 * Anfrage, kein Annehmen.
 */

export type PersonCard = { id: string; name: string; friends: boolean }

export async function findPerson(id: string): Promise<{ id: string; display_name: string } | null> {
  return queryOne<{ id: string; display_name: string }>(
    'select id, display_name from app_user where id = $1 and blocked_at is null',
    [id],
  )
}

/** Oeffentliche Termine, die die Person angelegt oder zugesagt hat und die nicht vorbei sind. */
export async function personUpcoming(userId: string, limit = 12): Promise<EventWithPlace[]> {
  return query<EventWithPlace>(
    `select distinct e.*, p.name as place_name, p.lat as place_lat, p.lon as place_lon,
            p.is_meetpoint as place_is_meetpoint,
            coalesce(c.display_name, 'Gelöschtes Konto') as creator_name
       from event e
       join place p on p.id = e.place_id
       left join app_user c on c.id = e.creator_id
       left join rsvp r on r.event_id = e.id and r.user_id = $1 and r.status = 'in'
      where e.visibility = 'public' and e.status = 'active' and p.hidden_at is null
        and e.starts_at + make_interval(mins => e.duration_min) > now()
        and (e.creator_id = $1 or r.user_id is not null)
      order by e.starts_at
      limit $2`,
    [userId, limit],
  )
}

/** Wie zwei Personen zueinander stehen. */
export async function relation(viewerId: string | null, otherId: string) {
  if (!viewerId || viewerId === otherId) {
    return { i_follow: false, follows_me: false, friends: false }
  }
  const [iFollow, followsMe] = await Promise.all([
    isFollowing(viewerId, otherId),
    isFollowing(otherId, viewerId),
  ])
  return { i_follow: iFollow, follows_me: followsMe, friends: iFollow && followsMe }
}

/** Wem man folgt und wer einem folgt, mit "Freunde" bei Gegenseitigkeit. */
export async function followLists(userId: string): Promise<{ following: PersonCard[]; followers: PersonCard[] }> {
  const rows = await query<{ id: string; name: string; i_follow: boolean; follows_me: boolean }>(
    `select u.id, u.display_name as name,
            exists (select 1 from user_follow where follower_id = $1 and followed_id = u.id) as i_follow,
            exists (select 1 from user_follow where follower_id = u.id and followed_id = $1) as follows_me
       from app_user u
      where u.blocked_at is null and u.id <> $1
        and (exists (select 1 from user_follow where follower_id = $1 and followed_id = u.id)
          or exists (select 1 from user_follow where follower_id = u.id and followed_id = $1))
      order by u.display_name`,
    [userId],
  )
  const card = (r: (typeof rows)[number]): PersonCard => ({
    id: r.id,
    name: r.name,
    friends: r.i_follow && r.follows_me,
  })
  return {
    following: rows.filter((r) => r.i_follow).map(card),
    followers: rows.filter((r) => r.follows_me).map(card),
  }
}

export const PERSON_GONE = 'Diese Person gibt es nicht mehr.'

/** Eine Person fuer die App: Name, wie man zueinander steht, was sie vorhat. */
export async function personJson(id: string, viewer: User | null) {
  const person = await findPerson(id)
  if (!person) return null
  const [rel, counts, upcoming, trust] = await Promise.all([
    relation(viewer?.id ?? null, person.id),
    followCounts(person.id),
    personUpcoming(person.id),
    trustOf(person.id),
  ])
  return {
    id: person.id,
    name: person.display_name,
    is_me: viewer?.id === person.id,
    ...rel,
    followers: counts.followers,
    following: counts.following,
    // Vertrauen (E22): Mitglied seit, bestaetigte Treffen, Abzeichen
    trust: trust && {
      member_since: isoDate(trust.member_since),
      meetings: trust.meetings,
      attended: trust.attended,
      confirmed: trust.confirmed,
      kudos: trust.kudos,
    },
    events: await Promise.all(
      upcoming.map(async (e) => ({ ...(await eventSummary(e)), place: { id: e.place_id, name: e.place_name } })),
    ),
  }
}
