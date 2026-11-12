import { exec, queryOne } from './db'
import { send } from './mail'
import { APP_NAME } from './brand'

/**
 * Eine Benachrichtigung an einen Nutzer.
 *
 * Landet immer im Posteingang der App (Tabelle notification) und zusaetzlich
 * als E-Mail im Postausgang. Solange es keinen Versanddienst gibt, ist der
 * Posteingang der Weg, alles lokal zu pruefen.
 */
export async function notify(
  userId: string,
  n: { kind: string; title: string; body?: string; url?: string; actorId?: string | null },
): Promise<void> {
  // actorId: die Person, die das ausgeloest hat. Beim Loeschen ihres Kontos
  // verschwinden dadurch auch die Nachrichten ueber sie (Fremdschluessel).
  const actorId = n.actorId ?? null
  await exec(
    `insert into notification (user_id, kind, title, body, url, actor_id)
     values ($1, $2, $3, $4, $5, $6)`,
    [userId, n.kind, n.title, n.body ?? null, n.url ?? null, actorId],
  )

  const user = await queryOne<{ email: string; display_name: string }>(
    'select email, display_name from app_user where id = $1',
    [userId],
  )
  if (!user) return

  const base = process.env.APP_URL ?? 'http://localhost:3000'
  await send(
    user.email,
    n.title,
    `Hallo ${user.display_name},\n\n${n.body ?? n.title}\n\n` +
      (n.url ? `${base}${n.url}\n\n` : '') +
      `Du bekommst das, weil du in ${APP_NAME} etwas abonniert hast oder jemandem folgst. ` +
      `Abos und Folgen kannst du in deinem Profil ändern.`,
    actorId,
  )
}

export async function unreadCount(userId: string): Promise<number> {
  const row = await queryOne<{ n: number }>(
    'select count(*)::int as n from notification where user_id = $1 and read_at is null',
    [userId],
  )
  return row?.n ?? 0
}
