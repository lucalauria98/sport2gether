import { queryOne } from './db'
import { getEvent, eventTitle } from './events'
import { followerIds } from './follows'
import { notify } from './notify'
import { subscribersForEvent } from './subscriptions'
import { activityKeyFromText, categoryOf } from './activities'
import { formatShort } from './format'

/**
 * Wer erfaehrt wovon. Alles landet im Posteingang der App und im Postausgang.
 *
 *   Neuer oeffentlicher Termin  -> Abonnenten des Orts und des Umkreises,
 *                                  dazu alle, die dem Ersteller folgen
 *   Zusage zu oeffentlichem Termin -> alle, die der Person folgen
 *
 * Private Termine (nur per Link) loesen nichts aus. Wer den Link hat, weiss
 * Bescheid, und wer ihn nicht hat, soll nichts erfahren.
 */

export async function fanOutNewEvent(eventId: string): Promise<number> {
  const ev = await getEvent(eventId)
  if (!ev || !ev.creator_id || ev.visibility !== 'public' || ev.status !== 'active') return 0

  const subs = await subscribersForEvent({
    place_id: ev.place_id,
    lat: ev.place_lat,
    lon: ev.place_lon,
    activityKey: activityKeyFromText(ev.activity),
    category: ev.category ?? categoryOf(activityKeyFromText(ev.activity)),
    exclude: ev.creator_id,
  })
  const fans = await followerIds(ev.creator_id)

  const targets = new Set<string>([...subs, ...fans])
  targets.delete(ev.creator_id)

  const title = eventTitle(ev)
  for (const uid of targets) {
    const viaFollow = fans.includes(uid)
    await notify(uid, {
      kind: 'new_event',
      title: viaFollow
        ? `${ev.creator_name} hat einen Termin angelegt: ${title}`
        : `Neu bei ${ev.place_name}: ${title}`,
      body: `${ev.activity} · ${ev.place_name} · ${formatShort(ev.starts_at)}`,
      url: `/events/${ev.id}`,
      actorId: ev.creator_id,
    })
  }
  return targets.size
}

export async function fanOutJoin(eventId: string, userId: string): Promise<number> {
  const ev = await getEvent(eventId)
  if (!ev || ev.visibility !== 'public' || ev.status !== 'active') return 0

  const person = await queryOne<{ display_name: string }>(
    'select display_name from app_user where id = $1',
    [userId],
  )
  if (!person) return 0

  const fans = await followerIds(userId)
  const title = eventTitle(ev)
  for (const uid of fans) {
    if (uid === userId) continue
    await notify(uid, {
      kind: 'follow_join',
      title: `${person.display_name} ist dabei: ${title}`,
      body: `${ev.place_name} · ${formatShort(ev.starts_at)}`,
      url: `/events/${ev.id}`,
      actorId: userId,
    })
  }
  return fans.length
}
