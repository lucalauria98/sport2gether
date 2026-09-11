import Link from 'next/link'
import { redirect } from 'next/navigation'
import { Empty } from '@/components/ui'
import { currentUser } from '@/lib/auth'
import { query, exec } from '@/lib/db'
import { formatRelative } from '@/lib/format'
import { markAllReadAction } from '@/lib/actions'

export const dynamic = 'force-dynamic'

export const metadata = { title: 'Posteingang' }

type Row = {
  id: string
  kind: string
  title: string
  body: string | null
  url: string | null
  read_at: Date | null
  created_at: Date
}

/**
 * Posteingang in der App. Solange kein E-Mail-Versand angebunden ist, ist das
 * der Ort, an dem man Abos und Folgen pruefen kann.
 */
export default async function NotificationsPage() {
  const user = await currentUser()
  if (!user) redirect('/anmelden')

  const rows = await query<Row>(
    `select id, kind, title, body, url, read_at, created_at
       from notification where user_id = $1
      order by created_at desc limit 100`,
    [user.id],
  )
  const unread = rows.filter((r) => !r.read_at).length

  // Was einmal angesehen wurde, gilt als gelesen.
  if (unread > 0) {
    await exec(
      'update notification set read_at = now() where user_id = $1 and read_at is null',
      [user.id],
    )
  }

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Posteingang</h1>
          <p className="mt-1 text-sm text-muted">
            Neue Termine an Orten, denen du folgst, in deinem Umkreis, und von Leuten, denen du
            folgst. Dazu Nachrücken und Absagen.
          </p>
        </div>
        {rows.length > 0 && (
          <form action={markAllReadAction}>
            <button type="submit" className="text-xs text-muted underline">
              alle als gelesen
            </button>
          </form>
        )}
      </div>

      {rows.length === 0 ? (
        <Empty>
          Noch nichts. Folge einem Ort oder einer Person, oder leg ein Umkreis-Abo in deinem{' '}
          <Link href="/profil" className="underline">
            Profil
          </Link>{' '}
          an.
        </Empty>
      ) : (
        <ul className="space-y-2">
          {rows.map((n) => {
            const inner = (
              <>
                <div className="flex items-baseline justify-between gap-3">
                  <span className={`text-sm ${n.read_at ? '' : 'font-semibold'}`}>{n.title}</span>
                  <span className="shrink-0 text-xs text-muted">{formatRelative(n.created_at)}</span>
                </div>
                {n.body && <p className="mt-1 text-sm text-muted">{n.body}</p>}
              </>
            )
            return (
              <li key={n.id}>
                {n.url ? (
                  <Link
                    href={n.url}
                    className={`block rounded-xl border px-4 py-3 transition hover:border-ink ${n.read_at ? 'border-line bg-surface' : 'border-brand/40 bg-green-50/40'}`}
                  >
                    {inner}
                  </Link>
                ) : (
                  <div className="rounded-xl border border-line bg-surface px-4 py-3">{inner}</div>
                )}
              </li>
            )
          })}
        </ul>
      )}

      <p className="text-xs text-muted">
        Jede Nachricht hier geht später auch als E-Mail raus. Der Versand ist noch nicht
        angebunden, im Entwicklungsmodus steht sie in der Konsole.
      </p>
    </div>
  )
}
