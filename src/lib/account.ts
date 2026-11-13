import { exec, query, queryOne } from './db'
import { cancelEvent, leaveEvent } from './events'

/**
 * Datenexport und Kontoloeschung (DSGVO Art. 15, 17, 20).
 */

/** Alles, was zu einer Person gespeichert ist, als einfaches Objekt. */
export async function exportUserData(userId: string): Promise<Record<string, unknown> | null> {
  const profile = await queryOne(
    `select id, email, display_name, bio, photo_url, sports, created_at
       from app_user where id = $1`,
    [userId],
  )
  if (!profile) return null

  const [events, places, rsvps, comments, subscriptions, following, followers, notifications, mails, reports, suggestions] =
    await Promise.all([
      query(
        `select e.id, e.activity, e.title, e.description, e.starts_at, e.duration_min,
                e.max_participants, e.min_participants, e.visibility, e.status,
                e.cancel_reason, e.created_at, p.name as place_name
           from event e join place p on p.id = e.place_id
          where e.creator_id = $1 order by e.starts_at`,
        [userId],
      ),
      query(
        `select id, name, lat, lon, features, description, street, created_at
           from place where created_by = $1 order by created_at`,
        [userId],
      ),
      query(
        `select r.event_id, e.title, e.activity, e.starts_at, r.status, r.message,
                r.attended, r.created_at, r.updated_at
           from rsvp r join event e on e.id = r.event_id
          where r.user_id = $1 order by e.starts_at`,
        [userId],
      ),
      query(
        `select id, event_id, body, deleted_at, created_at
           from comment where user_id = $1 order by created_at`,
        [userId],
      ),
      query(
        `select s.id, s.place_id, p.name as place_name, s.lat, s.lon, s.radius_m,
                s.activities, s.created_at
           from subscription s left join place p on p.id = s.place_id
          where s.user_id = $1 order by s.created_at`,
        [userId],
      ),
      query(
        `select u.id, u.display_name, f.created_at
           from user_follow f join app_user u on u.id = f.followed_id
          where f.follower_id = $1 order by f.created_at`,
        [userId],
      ),
      // Namen anderer gehoeren nicht in diesen Export, nur die Zahl.
      queryOne<{ n: number }>(
        'select count(*)::int as n from user_follow where followed_id = $1',
        [userId],
      ),
      query(
        `select kind, title, body, url, read_at, created_at
           from notification where user_id = $1 order by created_at`,
        [userId],
      ),
      query(
        `select subject, body, sent_at, created_at
           from outbox where lower(to_email) = lower($1) order by created_at`,
        [(profile as { email: string }).email],
      ),
      query(
        `select target_type, target_id, reason, created_at
           from report where reporter_id = $1 order by created_at`,
        [userId],
      ),
      query(
        'select text, created_at from activity_suggestion where user_id = $1 order by created_at',
        [userId],
      ),
    ])
  const feedback = await query(
    'select text, created_at from feedback where user_id = $1 order by created_at',
    [userId],
  )
  // Vertrauen (E22): eigene Abzeichen nur als Zahl, wer sie gab, bleibt bei den anderen
  const kudosGivenRows = await query(
    'select event_id, to_user, kind, created_at from kudos where from_user = $1 order by created_at',
    [userId],
  )
  const kudosReceived = await query(
    'select kind, count(*)::int as anzahl from kudos where to_user = $1 group by kind order by kind',
    [userId],
  )

  return {
    exportiert_am: new Date().toISOString(),
    profil: profile,
    angelegte_termine: events,
    angelegte_orte: places,
    zusagen: rsvps,
    kommentare: comments,
    abos: subscriptions,
    du_folgst: following,
    anzahl_folgende: followers?.n ?? 0,
    benachrichtigungen: notifications,
    e_mails: mails,
    meldungen: reports,
    vorschlaege: suggestions,
    ideen_und_feedback: feedback,
    abzeichen_vergeben: kudosGivenRows,
    abzeichen_erhalten: kudosReceived,
  }
}

/**
 * Loescht ein Konto vollstaendig.
 *
 * - Kuenftige eigene Termine werden abgesagt, alle Zugesagten erfahren davon.
 * - Bei fremden kuenftigen Terminen wird abgesagt, damit Wartende nachruecken.
 * - Kommentare und Termine bleiben ohne Autor stehen (Fremdschluessel
 *   "on delete set null", Anzeige "Gelöschtes Konto").
 * - Alles andere, was zur Person gehoert, wird geloescht.
 *
 * Die Schritte sind der Reihe nach wiederholbar: bricht etwas ab, kann man es
 * erneut ausfuehren. Das Konto selbst wird als Letztes entfernt.
 */
export async function deleteAccount(userId: string): Promise<boolean> {
  const user = await queryOne<{ email: string; display_name: string }>(
    'select email, display_name from app_user where id = $1',
    [userId],
  )
  if (!user) return false

  // Fremde kuenftige Termine: Zusage zurueckziehen, Wartende rutschen nach.
  const joined = await query<{ event_id: string }>(
    `select r.event_id from rsvp r join event e on e.id = r.event_id
      where r.user_id = $1 and r.status <> 'out' and e.starts_at > now()
        and e.creator_id is distinct from $1`,
    [userId],
  )
  for (const j of joined) await leaveEvent(j.event_id, userId)

  // Eigene Serien enden, es entstehen keine neuen Termine mehr (E13).
  await exec(`update series set status = 'ended' where creator_id = $1`, [userId])

  // Eigene kuenftige Termine absagen. Vorher die eigene Zusage loeschen,
  // damit die Person nicht selbst noch eine Absage-Mail bekommt.
  const own = await query<{ id: string }>(
    `select id from event where creator_id = $1 and status = 'active' and starts_at > now()`,
    [userId],
  )
  await exec('delete from rsvp where user_id = $1', [userId])
  for (const e of own) {
    await cancelEvent(
      e.id,
      'Das Konto der Person, die den Termin angelegt hat, wurde gelöscht.',
    )
  }

  // Benachrichtigungen und Mails anderer, die diese Person ausgeloest hat
  // (notification.actor_id, outbox.actor_id), gehen beim Loeschen des Kontos
  // ueber den Fremdschluessel (on delete cascade) mit weg.

  await exec('delete from notification where user_id = $1', [userId])
  await exec('delete from subscription where user_id = $1', [userId])
  await exec('delete from user_follow where follower_id = $1 or followed_id = $1', [userId])
  await exec('delete from user_session where user_id = $1', [userId])
  await exec("delete from report where target_type = 'user' and target_id = $1", [userId])
  await exec('delete from login_token where lower(email) = lower($1)', [user.email])
  await exec('delete from outbox where lower(to_email) = lower($1)', [user.email])

  // Letzter Schritt. Kommentare, Termine, Orte, Klicks, Meldungen und
  // Vorschlaege verlieren dabei nur den Verweis auf die Person.
  await exec('delete from app_user where id = $1', [userId])
  return true
}
