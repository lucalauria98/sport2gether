import { query, queryOne, exec } from './db'

/**
 * Abos (KONZEPT.md E8).
 *
 * Ein Abo ist ein Gebiet plus Aktivitaeten. Das Gebiet ist entweder ein
 * einzelner Ort ("diesem Platz folgen") oder ein Umkreis um einen Punkt.
 * Leere Aktivitaetenliste heisst: alles, was dort passiert.
 *
 * Der Umkreis wird mit der Haversine-Formel in gewoehnlichem SQL berechnet.
 * Fuer einige hundert Abos reicht das voellig, PostGIS kommt erst, wenn es
 * Zehntausende werden.
 */

export type Subscription = {
  id: string
  user_id: string
  place_id: string | null
  place_name: string | null
  lat: number | null
  lon: number | null
  radius_m: number | null
  activities: string[]
  /** Name der Gegend aus der App ("Zuhause"), sonst leer */
  label: string | null
  /** 'web' oder 'app' */
  origin: string
  created_at: Date
}

export async function listSubscriptions(userId: string): Promise<Subscription[]> {
  return query<Subscription>(
    `select s.*, p.name as place_name
       from subscription s
       left join place p on p.id = s.place_id
      where s.user_id = $1
      order by (s.place_id is null), p.name, s.created_at`,
    [userId],
  )
}

export async function isFollowingPlace(userId: string, placeId: string): Promise<boolean> {
  const row = await queryOne(
    'select 1 from subscription where user_id = $1 and place_id = $2 limit 1',
    [userId, placeId],
  )
  return Boolean(row)
}

export async function followPlace(userId: string, placeId: string): Promise<void> {
  if (await isFollowingPlace(userId, placeId)) return
  await exec('insert into subscription (user_id, place_id) values ($1, $2)', [userId, placeId])
}

export async function unfollowPlace(userId: string, placeId: string): Promise<void> {
  await exec('delete from subscription where user_id = $1 and place_id = $2', [userId, placeId])
}

export async function placeFollowerCount(placeId: string): Promise<number> {
  const row = await queryOne<{ n: number }>(
    'select count(*)::int as n from subscription where place_id = $1',
    [placeId],
  )
  return row?.n ?? 0
}

export async function createRadiusSubscription(
  userId: string,
  lat: number,
  lon: number,
  radiusM: number,
  activities: string[],
): Promise<void> {
  await exec(
    `insert into subscription (user_id, lat, lon, radius_m, activities)
     values ($1, $2, $3, $4, $5::text[])`,
    [userId, lat, lon, radiusM, activities],
  )
}

export async function deleteSubscription(userId: string, id: string): Promise<void> {
  await exec('delete from subscription where id = $1 and user_id = $2', [id, userId])
}

/**
 * Wer will von einem neuen Termin erfahren?
 * Alle mit einem Abo auf den Ort, alle mit einem passenden Umkreis, jeweils
 * nur, wenn die Aktivitaet passt oder das Abo keine Einschraenkung hat.
 */
export async function subscribersForEvent(ev: {
  place_id: string
  lat: number
  lon: number
  activityKey: string | null
  /** Kategorie des Termins (E23) */
  category?: string | null
  exclude: string
}): Promise<string[]> {
  const rows = await query<{ user_id: string }>(
    `select distinct s.user_id
       from subscription s
      where s.user_id <> $5
        and (
          s.place_id = $1
          or (
            s.place_id is null
            and 2 * 6371000 * asin(sqrt(
                  power(sin(radians($2 - s.lat) / 2), 2)
                  + cos(radians(s.lat)) * cos(radians($2))
                  * power(sin(radians($3 - s.lon) / 2), 2)
                )) <= s.radius_m
          )
        )
        and (
          (cardinality(s.activities) = 0 and cardinality(s.categories) = 0)
          or ($4::text is not null and $4::text = any(s.activities))
          or ($6::text is not null and $6::text = any(s.categories))
        )`,
    [ev.place_id, ev.lat, ev.lon, ev.activityKey, ev.exclude, ev.category ?? null],
  )
  return rows.map((r) => r.user_id)
}
