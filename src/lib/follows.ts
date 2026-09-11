import { query, queryOne, exec } from './db'

/**
 * Folgen (KONZEPT.md E6 Ergaenzung). Einseitig, ohne Bestaetigung.
 * Wer jemandem folgt, erfaehrt, wenn die Person einen oeffentlichen Termin
 * anlegt oder zusagt. Gegenseitiges Folgen ist spaeter "Freunde".
 */

export type PersonRow = {
  id: string
  display_name: string
  sports: string[]
}

export async function isFollowing(followerId: string, followedId: string): Promise<boolean> {
  const row = await queryOne(
    'select 1 from user_follow where follower_id = $1 and followed_id = $2',
    [followerId, followedId],
  )
  return Boolean(row)
}

export async function followUser(followerId: string, followedId: string): Promise<void> {
  if (followerId === followedId) return
  await exec(
    `insert into user_follow (follower_id, followed_id) values ($1, $2)
     on conflict do nothing`,
    [followerId, followedId],
  )
}

export async function unfollowUser(followerId: string, followedId: string): Promise<void> {
  await exec('delete from user_follow where follower_id = $1 and followed_id = $2', [
    followerId,
    followedId,
  ])
}

/** Wem folgt diese Person? */
export async function following(userId: string): Promise<PersonRow[]> {
  return query<PersonRow>(
    `select u.id, u.display_name, u.sports
       from user_follow f join app_user u on u.id = f.followed_id
      where f.follower_id = $1 and u.blocked_at is null
      order by u.display_name`,
    [userId],
  )
}

/** Wer folgt dieser Person? */
export async function followers(userId: string): Promise<PersonRow[]> {
  return query<PersonRow>(
    `select u.id, u.display_name, u.sports
       from user_follow f join app_user u on u.id = f.follower_id
      where f.followed_id = $1 and u.blocked_at is null
      order by u.display_name`,
    [userId],
  )
}

export async function followerIds(userId: string): Promise<string[]> {
  const rows = await query<{ follower_id: string }>(
    'select follower_id from user_follow where followed_id = $1',
    [userId],
  )
  return rows.map((r) => r.follower_id)
}

export async function followCounts(
  userId: string,
): Promise<{ following: number; followers: number }> {
  const row = await queryOne<{ following: number; followers: number }>(
    `select
       (select count(*)::int from user_follow where follower_id = $1) as following,
       (select count(*)::int from user_follow where followed_id = $1) as followers`,
    [userId],
  )
  return row ?? { following: 0, followers: 0 }
}
