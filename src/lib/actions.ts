'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { exec, queryOne } from './db'
import { headers } from 'next/headers'
import {
  clientIp,
  clearSessionCookie,
  currentUser,
  displayNameError,
  requestMagicLink,
  signOut,
} from './auth'
import { deleteAccount } from './account'
import { mailConfigured } from './mail'
import { isActivityKey, isFeatureKey } from './activities'
import { checkLimit } from './limits'
import {
  cancelEvent,
  getEvent,
  joinEvent,
  leaveEvent,
  type EventWithPlace,
} from './events'
import { fanOutJoin } from './fanout'
import { createEvent } from './event-write'
import { createReport } from './reports'
import { followUser, unfollowUser } from './follows'
import {
  createRadiusSubscription,
  deleteSubscription,
  followPlace,
  unfollowPlace,
} from './subscriptions'

/**
 * Alle schreibenden Vorgaenge laufen hier.
 *
 * KONZEPT.md Abschnitt 7, Regel 1 und 2: der Browser spricht ausschliesslich
 * mit eigenem Servercode, und die Rechtepruefung liegt in diesem Code, nicht
 * als Regelwerk in der Datenbank.
 */

export type ActionState = {
  ok?: boolean
  error?: string
  notice?: string
  devLink?: string
  conflicts?: EventWithPlace[]
  values?: Record<string, string>
}

function fail(error: string, extra: ActionState = {}): ActionState {
  return { ok: false, error, ...extra }
}

// ---------------------------------------------------------------------------
// Anmeldung
// ---------------------------------------------------------------------------

export async function requestLoginAction(
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  const email = String(form.get('email') ?? '')
  if (!z.email().safeParse(email.trim()).success) {
    return fail('Das sieht nicht nach einer E-Mail-Adresse aus.')
  }

  const ip = clientIp((await headers()).get('x-forwarded-for'))
  const link = await requestMagicLink(email, ip)
  if (!link) {
    // Gleiche Meldung fuer alle Adressen, verraet nichts ueber Konten
    return fail('Bitte warte ein paar Minuten, bevor du einen neuen Anmeldelink anforderst.')
  }

  // Ohne Versanddienst kaeme niemand hinein. In der Entwicklung zeigen wir den
  // Link deshalb direkt an. In Produktion ohne SMTP waere das ein Loch, denn
  // jeder koennte sich als jeder anmelden. Dann lieber ehrlich scheitern.
  if (!mailConfigured()) {
    if (process.env.NODE_ENV === 'production') {
      return fail(
        'Der E-Mail-Versand ist noch nicht eingerichtet, deshalb kann gerade niemand ' +
          'angemeldet werden. Bitte melde dich beim Betreiber.',
      )
    }
    return {
      ok: true,
      notice: 'Kein Versanddienst eingerichtet. Hier ist dein Anmeldelink:',
      devLink: link,
    }
  }

  return {
    ok: true,
    notice: 'Wir haben dir einen Anmeldelink geschickt. Er gilt 30 Minuten. Schau auch im Spam nach.',
  }
}

export async function signOutAction(): Promise<void> {
  await signOut()
  revalidatePath('/')
  redirect('/')
}

// ---------------------------------------------------------------------------
// Profil (KONZEPT.md E15)
// ---------------------------------------------------------------------------

export async function updateProfileAction(
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  const user = await currentUser()
  if (!user) return fail('Dafür musst du angemeldet sein.')

  const name = String(form.get('display_name') ?? '').trim()
  const nameError = displayNameError(name)
  if (nameError) return fail(nameError)

  const bio = String(form.get('bio') ?? '').trim().slice(0, 500) || null
  // Im Profil stehen Aktivitaeten (was man tut), nicht Ausstattung.
  const sports = form.getAll('sports').map(String).filter(isActivityKey)

  await exec(
    `update app_user set display_name = $2, bio = $3, sports = $4::text[] where id = $1`,
    [user.id, name, bio, sports],
  )

  revalidatePath('/profil')
  return { ok: true, notice: 'Profil gespeichert.' }
}

/**
 * Konto loeschen (DSGVO Art. 17). Zur Sicherheit muss die eigene E-Mail-Adresse
 * eingetippt werden, ein versehentlicher Klick reicht nicht.
 */
export async function deleteAccountAction(
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  const user = await currentUser()
  if (!user) return fail('Dafür musst du angemeldet sein.')

  const typed = String(form.get('confirm_email') ?? '').trim().toLowerCase()
  if (typed !== user.email.toLowerCase()) {
    return fail('Die E-Mail-Adresse stimmt nicht. Zur Bestätigung bitte genau deine Adresse eintippen.')
  }

  await deleteAccount(user.id)
  await clearSessionCookie()
  revalidatePath('/', 'layout')
  redirect('/')
}

/** Vorschlag fuer eine fehlende Sportart. Die Liste selbst bleibt fest (E4). */
export async function suggestActivityAction(
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  const user = await currentUser()
  const text = String(form.get('text') ?? '').trim().slice(0, 120)
  if (text.length < 2) return fail('Bitte schreib, was fehlt.')

  await exec('insert into activity_suggestion (user_id, text) values ($1, $2)', [
    user?.id ?? null,
    text,
  ])

  return { ok: true, notice: `Danke. „${text}“ ist notiert.` }
}

// ---------------------------------------------------------------------------
// Orte (KONZEPT.md E2, E3)
// ---------------------------------------------------------------------------

const placeSchema = z.object({
  name: z.string().trim().min(3, 'Bitte gib dem Ort einen Namen.').max(120),
  lat: z.coerce.number().min(-90).max(90),
  lon: z.coerce.number().min(-180).max(180),
  description: z.string().trim().max(1000).optional(),
})

export async function createPlaceAction(
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  const user = await currentUser()
  if (!user) return fail('Dafür musst du angemeldet sein.')

  const parsed = placeSchema.safeParse({
    name: form.get('name'),
    lat: form.get('lat'),
    lon: form.get('lon'),
    description: form.get('description') ?? undefined,
  })
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? 'Bitte prüfe deine Eingaben.')
  }

  const features = form.getAll('features').map(String).filter(isFeatureKey)
  if (features.length === 0) {
    return fail('Wähle mindestens eine Ausstattung aus, damit man den Ort findet.')
  }

  const placeLimit = await checkLimit(user, 'place')
  if (placeLimit) return fail(placeLimit)

  const row = await queryOne<{ id: string }>(
    `insert into place (name, lat, lon, source, features, description, created_by)
     values ($1, $2, $3, 'user', $4::text[], $5, $6) returning id`,
    [
      parsed.data.name,
      parsed.data.lat,
      parsed.data.lon,
      features,
      parsed.data.description ?? null,
      user.id,
    ],
  )

  revalidatePath('/')
  redirect(`/orte/${row!.id}`)
}

/**
 * Ausstattung eines Ortes korrigieren, samt Stueckzahl. Jeder darf das (E3).
 * Setzt features_edited, damit der OSM-Import die Korrektur nicht wieder
 * ueberschreibt.
 */
export async function updatePlaceFeaturesAction(
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  const user = await currentUser()
  if (!user) return fail('Dafür musst du angemeldet sein.')

  const placeId = String(form.get('place_id') ?? '')
  const features = [...new Set(form.getAll('features').map(String).filter(isFeatureKey))]
  if (features.length === 0) return fail('Mindestens eine Ausstattung muss bleiben.')

  const counts: Record<string, number> = {}
  for (const k of features) {
    const n = Number(form.get(`count_${k}`) ?? 1)
    counts[k] = Number.isFinite(n) && n >= 1 ? Math.min(99, Math.round(n)) : 1
  }

  await exec(
    `update place set features = $2::text[], feature_counts = $3::jsonb, features_edited = true
      where id = $1`,
    [placeId, features, JSON.stringify(counts)],
  )
  revalidatePath(`/orte/${placeId}`)
  revalidatePath('/')
  return { ok: true, notice: 'Gespeichert. Der nächste OSM-Import lässt das so stehen.' }
}

// ---------------------------------------------------------------------------
// Folgen und Abos (KONZEPT.md E6 Ergaenzung, E8)
// ---------------------------------------------------------------------------

export async function followPlaceAction(form: FormData): Promise<void> {
  const user = await currentUser()
  if (!user) return
  const placeId = String(form.get('place_id') ?? '')
  await followPlace(user.id, placeId)
  revalidatePath(`/orte/${placeId}`)
  revalidatePath('/profil')
}

export async function unfollowPlaceAction(form: FormData): Promise<void> {
  const user = await currentUser()
  if (!user) return
  const placeId = String(form.get('place_id') ?? '')
  await unfollowPlace(user.id, placeId)
  revalidatePath(`/orte/${placeId}`)
  revalidatePath('/profil')
}

export async function followUserAction(form: FormData): Promise<void> {
  const user = await currentUser()
  if (!user) return
  const other = String(form.get('user_id') ?? '')
  await followUser(user.id, other)
  revalidatePath(`/nutzer/${other}`)
  revalidatePath('/profil')
}

export async function unfollowUserAction(form: FormData): Promise<void> {
  const user = await currentUser()
  if (!user) return
  const other = String(form.get('user_id') ?? '')
  await unfollowUser(user.id, other)
  revalidatePath(`/nutzer/${other}`)
  revalidatePath('/profil')
}

export async function createRadiusSubscriptionAction(
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  const user = await currentUser()
  if (!user) return fail('Dafür musst du angemeldet sein.')

  const lat = Number(form.get('lat'))
  const lon = Number(form.get('lon'))
  const radius = Number(form.get('radius_m'))
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    return fail('Setz zuerst einen Mittelpunkt auf der Karte.')
  }
  if (![1000, 2000, 3000, 5000, 10000].includes(radius)) return fail('Ungültiger Umkreis.')

  const activities = form.getAll('activities').map(String).filter(isActivityKey)
  await createRadiusSubscription(user.id, lat, lon, radius, activities)

  revalidatePath('/profil')
  return {
    ok: true,
    notice: `Abonniert: ${radius / 1000} km Umkreis${activities.length ? `, ${activities.length} Aktivitäten` : ', alle Aktivitäten'}.`,
  }
}

export async function deleteSubscriptionAction(form: FormData): Promise<void> {
  const user = await currentUser()
  if (!user) return
  await deleteSubscription(user.id, String(form.get('id') ?? ''))
  revalidatePath('/profil')
}

export async function markAllReadAction(): Promise<void> {
  const user = await currentUser()
  if (!user) return
  await exec('update notification set read_at = now() where user_id = $1 and read_at is null', [
    user.id,
  ])
  revalidatePath('/benachrichtigungen')
  revalidatePath('/', 'layout')
}

/**
 * Zaehlt einen Klick auf den Betreiber-Link eines Bezahlplatzes.
 * Pflicht laut KONZEPT.md E5.
 */
export async function trackOutboundAction(form: FormData): Promise<void> {
  const user = await currentUser()
  const placeId = String(form.get('place_id') ?? '')

  const place = await queryOne<{ operator_url: string | null }>(
    'select operator_url from place where id = $1',
    [placeId],
  )
  if (!place?.operator_url) return

  await exec('insert into outbound_click (place_id, user_id) values ($1, $2)', [
    placeId,
    user?.id ?? null,
  ])

  redirect(place.operator_url)
}

// ---------------------------------------------------------------------------
// Events (KONZEPT.md E12, E14)
// ---------------------------------------------------------------------------

function emptyToUndefined(v: FormDataEntryValue | null): string | undefined {
  const s = v == null ? '' : String(v).trim()
  return s === '' ? undefined : s
}

export async function createEventAction(
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  const user = await currentUser()
  if (!user) return fail('Dafür musst du angemeldet sein.')

  const raw: Record<string, string> = {}
  for (const k of [
    'place_id',
    'activity',
    'title',
    'description',
    'starts_at',
    'duration_min',
    'max_participants',
    'min_participants',
    'visibility',
  ]) {
    const v = form.get(k)
    if (v != null) raw[k] = String(v)
  }
  // Rohwerte fuer das erneute Befuellen des Formulars aufheben.
  const values = { ...raw }

  /**
   * Konfliktanzeige statt Sperre (KONZEPT.md E14 und Leitsatz L1).
   * Beim ersten Absenden kommen ueberschneidende Termine zurueck, beim
   * zweiten (force) wird angelegt. Die Pruefregeln stehen in event-write.ts,
   * damit die App dieselben bekommt.
   */
  const placeId = raw.place_id ?? ''
  const result = await createEvent(user, placeId, raw, form.get('force') === '1')
  if (!result.ok) {
    if ('conflicts' in result) return { ok: false, conflicts: result.conflicts, values }
    return fail(result.error, { values })
  }

  revalidatePath(`/orte/${placeId}`)
  revalidatePath('/')
  redirect(`/events/${result.id}`)
}

export async function joinAction(form: FormData): Promise<void> {
  const user = await currentUser()
  if (!user) return

  const eventId = String(form.get('event_id') ?? '')
  const message = emptyToUndefined(form.get('message')) ?? null

  await joinEvent(eventId, user.id, message)
  // Wer dieser Person folgt, erfaehrt von der Zusage.
  await fanOutJoin(eventId, user.id)
  revalidatePath(`/events/${eventId}`)
}

export async function leaveAction(form: FormData): Promise<void> {
  const user = await currentUser()
  if (!user) return

  const eventId = String(form.get('event_id') ?? '')
  await leaveEvent(eventId, user.id)
  revalidatePath(`/events/${eventId}`)
}

export async function cancelEventAction(form: FormData): Promise<void> {
  const user = await currentUser()
  if (!user) return

  const eventId = String(form.get('event_id') ?? '')
  const ev = await getEvent(eventId)
  if (!ev) return
  // Rechtepruefung im Anwendungscode, siehe KONZEPT.md Abschnitt 7 Regel 2.
  if (ev.creator_id !== user.id && !user.is_admin) return

  await cancelEvent(eventId, emptyToUndefined(form.get('reason')) ?? null)
  revalidatePath(`/events/${eventId}`)
  revalidatePath(`/orte/${ev.place_id}`)
}

// ---------------------------------------------------------------------------
// Kommentare (KONZEPT.md E11)
// ---------------------------------------------------------------------------

export async function commentAction(
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  const user = await currentUser()
  if (!user) return fail('Dafür musst du angemeldet sein.')

  const eventId = String(form.get('event_id') ?? '')
  const body = String(form.get('body') ?? '').trim().slice(0, 2000)
  if (body.length === 0) return fail('Bitte schreib etwas.')

  const limit = await checkLimit(user, 'comment')
  if (limit) return fail(limit)

  await exec('insert into comment (event_id, user_id, body) values ($1, $2, $3)', [
    eventId,
    user.id,
    body,
  ])
  revalidatePath(`/events/${eventId}`)
  return { ok: true }
}

export async function deleteCommentAction(form: FormData): Promise<void> {
  const user = await currentUser()
  if (!user) return

  const commentId = String(form.get('comment_id') ?? '')
  const eventId = String(form.get('event_id') ?? '')

  const c = await queryOne<{ user_id: string }>('select user_id from comment where id = $1', [
    commentId,
  ])
  if (!c) return
  if (c.user_id !== user.id && !user.is_admin) return

  await exec('update comment set deleted_at = now() where id = $1', [commentId])
  revalidatePath(`/events/${eventId}`)
}

// ---------------------------------------------------------------------------
// Melden (KONZEPT.md E11: Pflicht, nicht optional)
// ---------------------------------------------------------------------------

export async function reportAction(
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  const user = await currentUser()
  const result = await createReport(
    user,
    String(form.get('target_type') ?? ''),
    String(form.get('target_id') ?? ''),
    String(form.get('reason') ?? ''),
  )
  if (!result.ok) return fail(result.error)
  return { ok: true, notice: 'Danke, die Meldung ist angekommen.' }
}
