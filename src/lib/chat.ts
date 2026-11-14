import { exec, query, queryOne } from './db'
import { DELETED_ACCOUNT, type EventRow } from './events'
import { checkLimit } from './limits'

/**
 * Gruppenchat (KONZEPT.md E11, E21).
 *
 * - Die Gruppe ist der Termin: wer zugesagt hat oder wartet, und wer ihn
 *   angelegt hat. Nur diese Leute lesen und schreiben.
 * - Bei einer Serie gehoert der Chat der Serie. Er bleibt ueber alle Wochen
 *   derselbe, dabei ist, wer bei irgendeinem Termin der Serie zugesagt hat.
 * - Keine Direktnachrichten, kein Echtzeitdienst. Die App fragt nach, solange
 *   der Chat offen ist. Technisch ist es der Kommentarstrang (Tabelle comment).
 * - Loeschen darf, wer geschrieben hat, wer den Termin angelegt hat, und der
 *   Admin. Melden geht ueber die Meldungen (Ziel "comment").
 */

export type Chat = { kind: 'event' | 'series'; id: string }

type ChatEvent = Pick<EventRow, 'id' | 'creator_id' | 'series_id'>

export const MESSAGE_MAX = 2000
/** So viele Nachrichten liefert der Chat hoechstens, die neuesten. */
export const MESSAGES_SHOWN = 200

/** Zu welchem Chat ein Termin gehoert: bei Serien zu dem der Serie. */
export function chatOf(ev: Pick<EventRow, 'id' | 'series_id'>): Chat {
  return ev.series_id ? { kind: 'series', id: ev.series_id } : { kind: 'event', id: ev.id }
}

function chatKey(c: Chat): string {
  return `${c.kind === 'series' ? 's' : 'e'}:${c.id}`
}

function chatWhere(c: Chat, param = '$1'): string {
  return c.kind === 'series' ? `c.series_id = ${param}` : `c.event_id = ${param}`
}

/** Gehoert die Person zur Gruppe des Termins? */
export async function isChatMember(ev: ChatEvent, userId: string | null | undefined): Promise<boolean> {
  if (!userId) return false
  if (ev.creator_id === userId) return true
  const c = chatOf(ev)
  const row =
    c.kind === 'series'
      ? await queryOne(
          `select 1 from series where id = $1 and creator_id = $2
           union all
           select 1 from rsvp r join event e on e.id = r.event_id
            where e.series_id = $1 and r.user_id = $2 and r.status in ('in', 'waiting')
           limit 1`,
          [c.id, userId],
        )
      : await queryOne(
          `select 1 from rsvp where event_id = $1 and user_id = $2 and status in ('in', 'waiting')`,
          [c.id, userId],
        )
  return row !== null
}

/** Wer Nachrichten anderer loeschen darf: wer den Termin oder die Serie angelegt hat. */
async function isChatOwner(ev: ChatEvent, userId: string): Promise<boolean> {
  if (ev.creator_id === userId) return true
  if (!ev.series_id) return false
  return (await queryOne('select 1 from series where id = $1 and creator_id = $2', [ev.series_id, userId])) !== null
}

export type ChatMessage = {
  id: string
  /** Leer, wenn das Konto geloescht wurde. */
  user_id: string | null
  display_name: string
  body: string
  created_at: Date
}

/** Die neuesten Nachrichten, aelteste zuerst. Gesperrte Konten fehlen. */
export async function chatMessages(c: Chat, limit = MESSAGES_SHOWN): Promise<ChatMessage[]> {
  const rows = await query<ChatMessage>(
    `select c.id, c.user_id, coalesce(u.display_name, '${DELETED_ACCOUNT}') as display_name,
            c.body, c.created_at
       from comment c left join app_user u on u.id = c.user_id
      where ${chatWhere(c)} and c.deleted_at is null and u.blocked_at is null
      order by c.created_at desc
      limit $2`,
    [c.id, limit],
  )
  return rows.reverse()
}

export async function chatCount(c: Chat): Promise<number> {
  const row = await queryOne<{ n: number }>(
    `select count(*)::int as n from comment c where ${chatWhere(c)} and c.deleted_at is null`,
    [c.id],
  )
  return row?.n ?? 0
}

/** Neue Nachrichten anderer seit dem letzten Lesen. */
export async function unreadCount(userId: string, c: Chat): Promise<number> {
  const row = await queryOne<{ n: number }>(
    `select count(*)::int as n from comment c
      where ${chatWhere(c)} and c.deleted_at is null
        and c.user_id is distinct from $2
        and c.created_at > coalesce(
          (select read_at from chat_read where user_id = $2 and chat = $3), '-infinity')`,
    [c.id, userId, chatKey(c)],
  )
  return row?.n ?? 0
}

export async function markRead(userId: string, c: Chat, at: Date = new Date()): Promise<void> {
  await exec(
    `insert into chat_read (user_id, chat, read_at) values ($1, $2, $3)
     on conflict (user_id, chat) do update set read_at = greatest(chat_read.read_at, excluded.read_at)`,
    [userId, chatKey(c), at],
  )
}

type Writer = { id: string; is_admin: boolean }
type Fail = { ok: false; error: string; status: number }

export async function postMessage(
  ev: ChatEvent,
  user: Writer,
  raw: unknown,
): Promise<{ ok: true; message: ChatMessage } | Fail> {
  const body = typeof raw === 'string' ? raw.trim() : ''
  if (body.length === 0) return { ok: false, error: 'Bitte schreib etwas.', status: 400 }
  if (body.length > MESSAGE_MAX) {
    return { ok: false, error: `Höchstens ${MESSAGE_MAX} Zeichen.`, status: 400 }
  }
  if (!(await isChatMember(ev, user.id))) {
    return { ok: false, error: 'Sag zu, um mitzuschreiben.', status: 403 }
  }
  const limit = await checkLimit(user, 'comment')
  if (limit) return { ok: false, error: limit, status: 429 }

  const c = chatOf(ev)
  const row = await queryOne<{ id: string; created_at: Date }>(
    `insert into comment (event_id, series_id, user_id, body) values ($1, $2, $3, $4)
     returning id, created_at`,
    [c.kind === 'event' ? c.id : null, c.kind === 'series' ? c.id : null, user.id, body],
  )
  await markRead(user.id, c, row!.created_at)
  const name = await queryOne<{ display_name: string }>('select display_name from app_user where id = $1', [user.id])
  return {
    ok: true,
    message: {
      id: row!.id,
      user_id: user.id,
      display_name: name?.display_name ?? DELETED_ACCOUNT,
      body,
      created_at: row!.created_at,
    },
  }
}

/** Darf diese Person die Nachricht loeschen? */
export async function canDeleteMessage(
  ev: ChatEvent,
  message: Pick<ChatMessage, 'user_id'>,
  user: Writer | null,
): Promise<boolean> {
  if (!user) return false
  if (user.is_admin || message.user_id === user.id) return true
  return isChatOwner(ev, user.id)
}

/** Termin, zu dessen Chat die Nachricht gehoert. Bei Serien irgendeiner der Serie. */
async function eventOfMessage(id: string): Promise<(ChatEvent & { user_id: string | null }) | null> {
  return queryOne<ChatEvent & { user_id: string | null }>(
    `select e.id, e.creator_id, e.series_id, c.user_id
       from comment c
       join event e on e.id = c.event_id
                    or (c.event_id is null and e.series_id = c.series_id)
      where c.id = $1 and c.deleted_at is null
      order by e.series_index nulls first
      limit 1`,
    [id],
  )
}

export async function deleteMessage(id: string, user: Writer): Promise<{ ok: true } | Fail> {
  const ev = await eventOfMessage(id)
  if (!ev) return { ok: false, error: 'Diese Nachricht gibt es nicht mehr.', status: 404 }
  if (!(await canDeleteMessage(ev, ev, user))) {
    return { ok: false, error: 'Das darfst du nicht löschen.', status: 403 }
  }
  await exec('update comment set deleted_at = now() where id = $1', [id])
  return { ok: true }
}
