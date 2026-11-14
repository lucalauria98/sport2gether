import Link from 'next/link'
import ActionForm from '@/components/ActionForm'
import { Card, Empty, Heading } from '@/components/ui'
import { formatFull, formatRelative, formatShort } from '@/lib/format'
import {
  counts,
  eventTitle,
  myRsvp,
  overlapping,
  participants,
  type EventWithPlace,
} from '@/lib/events'
import { currentUser } from '@/lib/auth'
import { audienceLabel } from '@/lib/audience'
import { canDeleteMessage, chatCount, chatMessages, chatOf, isChatMember, markRead } from '@/lib/chat'
import {
  cancelEventAction,
  commentAction,
  deleteCommentAction,
  joinAction,
  leaveAction,
  reportAction,
} from '@/lib/actions'

const btn =
  'rounded-lg px-4 py-2.5 font-medium transition disabled:opacity-50'
const field =
  'w-full rounded-lg border border-line bg-surface px-3 py-2 outline-none focus:border-ink'

export default async function EventDetail({ event }: { event: EventWithPlace }) {
  const user = await currentUser()

  // Gruppenchat (E11, E21): nur wer dazugehoert, liest mit
  const chat = chatOf(event)
  const member = await isChatMember(event, user?.id)
  const [going, people, thread, chatTotal, mine, alsoHere] = await Promise.all([
    counts(event.id),
    participants(event.id),
    member ? chatMessages(chat) : Promise.resolve([]),
    chatCount(chat),
    user ? myRsvp(event.id, user.id) : Promise.resolve(null),
    overlapping(event.place_id, new Date(event.starts_at), event.duration_min, event.id),
  ])
  if (member && user) await markRead(user.id, chat)
  const deletable = new Set(
    (await Promise.all(thread.map(async (c) => ((await canDeleteMessage(event, c, user)) ? c.id : null)))).filter(Boolean),
  )

  const attending = people.filter((p) => p.status === 'in')
  const waiting = people.filter((p) => p.status === 'waiting')

  // Zielgruppe (E24)
  const audience = audienceLabel({
    for_genders: event.for_genders ?? null,
    min_age: event.min_age ?? null,
    max_age: event.max_age ?? null,
  })
  const cancelled = event.status === 'cancelled'
  const past = new Date(event.starts_at).getTime() < Date.now() - event.duration_min * 60_000
  const isCreator = user?.id === event.creator_id
  const full = event.max_participants !== null && going.going >= event.max_participants

  const base = process.env.APP_URL ?? 'http://localhost:3000'
  const shareUrl =
    event.visibility === 'link' ? `${base}/e/${event.share_slug}` : `${base}/events/${event.id}`

  const missing =
    event.min_participants !== null ? Math.max(0, event.min_participants - going.going) : 0

  return (
    <div className="space-y-6">
      <div>
        <Link href={`/orte/${event.place_id}`} className="text-sm text-muted hover:text-ink">
          ← {event.place_name}
        </Link>
        <h1
          className={`mt-2 text-2xl font-bold tracking-tight sm:text-3xl ${cancelled ? 'text-muted line-through' : ''}`}
        >
          {eventTitle(event)}
        </h1>
        <p className="mt-1 text-muted">
          {formatFull(event.starts_at)} · {event.duration_min} Minuten
          {!past && !cancelled && <span className="ml-1">({formatRelative(event.starts_at)})</span>}
        </p>
        {audience && <p className="mt-1 text-sm font-medium">{audience}</p>}
        <p className="mt-1 text-sm text-muted">
          {event.activity} · angelegt von{' '}
          {event.creator_id ? (
            <Link href={`/nutzer/${event.creator_id}`} className="underline hover:text-ink">
              {event.creator_name}
            </Link>
          ) : (
            <span>{event.creator_name}</span>
          )}
        </p>
      </div>

      {cancelled && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          <p className="font-semibold">Dieser Termin wurde abgesagt.</p>
          {event.cancel_reason && <p className="mt-1">{event.cancel_reason}</p>}
        </div>
      )}

      {event.description && (
        <Card>
          <p className="whitespace-pre-line">{event.description}</p>
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="space-y-6">
          {/* --- Zusagen (KONZEPT.md E12) --- */}
          <Card>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <Heading>Wer ist dabei</Heading>
              <p className="text-sm text-muted">
                {going.going} dabei
                {event.max_participants ? ` von ${event.max_participants}` : ''}
                {going.waiting > 0 ? ` · ${going.waiting} auf der Warteliste` : ''}
              </p>
            </div>

            {/*
              Termine fallen nicht aus. Auch zu zweit statt zu fuenft kann man
              sich treffen. Die Wunschzahl ist ein Ziel, keine Bedingung.
            */}
            {missing > 0 && !cancelled && !past && (
              <p className="mb-3 rounded-lg bg-canvas px-3 py-2 text-sm text-muted">
                {missing === 1
                  ? `Noch eine Person bis zur Wunschzahl von ${event.min_participants}. Stattfinden tut es so oder so.`
                  : `Noch ${missing} bis zur Wunschzahl von ${event.min_participants}. Stattfinden tut es so oder so.`}
              </p>
            )}

            {attending.length === 0 ? (
              <Empty>Noch niemand. Sei der Erste.</Empty>
            ) : (
              <ul className="space-y-2">
                {attending.map((p) => (
                  <li key={p.user_id} className="rounded-lg bg-canvas px-3 py-2 text-sm">
                    <Link href={`/nutzer/${p.user_id}`} className="font-medium hover:underline">
                      {p.display_name}
                    </Link>
                    {p.message && <span className="text-muted"> · „{p.message}“</span>}
                  </li>
                ))}
              </ul>
            )}

            {waiting.length > 0 && (
              <>
                <p className="mt-4 mb-2 text-xs font-semibold tracking-wide text-muted uppercase">
                  Warteliste
                </p>
                <ul className="space-y-2">
                  {waiting.map((p, i) => (
                    <li
                      key={p.user_id}
                      className="rounded-lg border border-dashed border-line px-3 py-2 text-sm"
                    >
                      <span className="text-muted">{i + 1}.</span>{' '}
                      <Link href={`/nutzer/${p.user_id}`} className="font-medium hover:underline">
                        {p.display_name}
                      </Link>
                      {p.message && <span className="text-muted"> · „{p.message}“</span>}
                    </li>
                  ))}
                </ul>
                <p className="mt-2 text-xs text-muted">
                  Sagt jemand ab, rückt der Erste automatisch nach und bekommt eine Nachricht.
                </p>
              </>
            )}
          </Card>

          {/* --- Kommentarstrang (KONZEPT.md E11) --- */}
          <Card>
            <Heading>Gruppenchat</Heading>
            {chat.kind === 'series' && (
              <p className="-mt-2 mb-3 text-xs text-muted">Ein Chat für alle Termine der Serie.</p>
            )}

            {!member ? (
              <Empty>
                {chatTotal === 0
                  ? 'Noch nichts geschrieben.'
                  : chatTotal === 1
                    ? 'Eine Nachricht.'
                    : `${chatTotal} Nachrichten.`}{' '}
                Wer zusagt, liest und schreibt mit.
              </Empty>
            ) : thread.length === 0 ? (
              <Empty>Noch nichts besprochen.</Empty>
            ) : (
              <ul className="space-y-3">
                {thread.map((c) => (
                  <li key={c.id} className="rounded-lg bg-canvas px-3 py-2">
                    <div className="flex items-baseline justify-between gap-2">
                      {c.user_id ? (
                        <Link href={`/nutzer/${c.user_id}`} className="text-sm font-medium hover:underline">
                          {c.display_name}
                        </Link>
                      ) : (
                        <span className="text-sm font-medium text-muted">{c.display_name}</span>
                      )}
                      <span className="text-xs text-muted">{formatShort(c.created_at)}</span>
                    </div>
                    <p className="mt-1 text-sm whitespace-pre-line">{c.body}</p>
                    {deletable.has(c.id) && (
                      <form action={deleteCommentAction} className="mt-1">
                        <input type="hidden" name="comment_id" value={c.id} />
                        <input type="hidden" name="event_id" value={event.id} />
                        <button type="submit" className="text-xs text-muted underline">
                          löschen
                        </button>
                      </form>
                    )}
                  </li>
                ))}
              </ul>
            )}

            {member ? (
              <ActionForm action={commentAction} className="mt-4 space-y-2">
                <input type="hidden" name="event_id" value={event.id} />
                <textarea
                  name="body"
                  required
                  rows={2}
                  placeholder="Ich komme zehn Minuten später. Bringt jemand einen Ball mit?"
                  className={field}
                />
                <button
                  type="submit"
                  className={`${btn} border border-line hover:border-ink`}
                >
                  Absenden
                </button>
              </ActionForm>
            ) : !user ? (
              <p className="mt-4 text-sm text-muted">
                <Link href="/anmelden" className="underline">
                  Anmelden
                </Link>{' '}
                und zusagen, um mitzureden.
              </p>
            ) : null}
          </Card>
        </div>

        <aside className="space-y-4">
          {/* --- Zusagen und Absagen --- */}
          {!cancelled && !past && (
            <Card>
              {!user ? (
                <>
                  <p className="text-sm text-muted">
                    Zum Zusagen brauchst du ein Konto. Ansehen kannst du alles ohne.
                  </p>
                  <Link
                    href="/anmelden"
                    className={`${btn} mt-3 block bg-brand text-center text-white hover:bg-brand-dark`}
                  >
                    Anmelden und zusagen
                  </Link>
                </>
              ) : mine && mine.status !== 'out' ? (
                <>
                  <p className="text-sm font-medium">
                    {mine.status === 'in'
                      ? 'Du bist dabei.'
                      : 'Du stehst auf der Warteliste.'}
                  </p>
                  {mine.status === 'waiting' && (
                    <p className="mt-1 text-xs text-muted">
                      Sobald ein Platz frei wird, rückst du automatisch nach.
                    </p>
                  )}
                  <form action={leaveAction} className="mt-3">
                    <input type="hidden" name="event_id" value={event.id} />
                    <button
                      type="submit"
                      className={`${btn} w-full border border-line hover:border-ink`}
                    >
                      Doch nicht, absagen
                    </button>
                  </form>
                </>
              ) : (
                <form action={joinAction} className="space-y-3">
                  <input type="hidden" name="event_id" value={event.id} />
                  {full && (
                    <p className="rounded-lg bg-canvas px-3 py-2 text-xs text-muted">
                      Voll. Du kommst auf die Warteliste und rückst automatisch nach, wenn
                      jemand absagt.
                    </p>
                  )}
                  <textarea
                    name="message"
                    rows={2}
                    placeholder="Kurze Nachricht (freiwillig)"
                    className={field}
                  />
                  <button
                    type="submit"
                    className={`${btn} w-full bg-brand text-white hover:bg-brand-dark`}
                  >
                    {full ? 'Auf die Warteliste' : 'Ich bin dabei'}
                  </button>
                </form>
              )}
            </Card>
          )}

          {/* --- Teilen (KONZEPT.md E6: der Link ist der Wachstumskanal) --- */}
          <Card className="text-sm">
            <p className="font-medium">Weitersagen</p>
            <p className="mt-1 text-xs text-muted">
              {event.visibility === 'link'
                ? 'Nur wer diesen Link hat, sieht den Termin.'
                : 'Schick den Link in deine Gruppe.'}
            </p>
            <input
              readOnly
              value={shareUrl}
              className="mt-2 w-full rounded-lg border border-line bg-canvas px-2 py-1.5 text-xs"
            />
          </Card>

          {/* --- Wer noch da ist (KONZEPT.md E14, Sichtbarkeit in beide Richtungen) --- */}
          {alsoHere.length > 0 && (
            <Card className="text-sm">
              <p className="font-medium">Zur gleichen Zeit hier</p>
              <p className="mt-1 text-xs text-muted">
                Ihr könnt euch absprechen oder zusammentun.
              </p>
              <ul className="mt-2 space-y-2">
                {alsoHere.map((c) => (
                  <li key={c.id}>
                    <Link href={`/events/${c.id}`} className="text-brand underline">
                      {eventTitle(c)} · {formatShort(c.starts_at)}
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          {isCreator && !cancelled && !past && (
            <Card className="text-sm">
              <details>
                <summary className="cursor-pointer font-medium">Termin absagen</summary>
                <p className="mt-2 text-xs text-muted">
                  Alle, die zugesagt haben, bekommen eine Nachricht.
                </p>
                <form action={cancelEventAction} className="mt-3 space-y-2">
                  <input type="hidden" name="event_id" value={event.id} />
                  <input
                    name="reason"
                    placeholder="Grund (freiwillig)"
                    className={`${field} text-sm`}
                  />
                  <button
                    type="submit"
                    className="rounded-lg border border-red-300 px-3 py-1.5 text-sm text-red-700 transition hover:bg-red-50"
                  >
                    Absagen
                  </button>
                </form>
              </details>
            </Card>
          )}

          <Card className="text-sm">
            <details>
              <summary className="cursor-pointer text-muted">Diesen Termin melden</summary>
              <ActionForm action={reportAction} className="mt-3 space-y-2">
                <input type="hidden" name="target_type" value="event" />
                <input type="hidden" name="target_id" value={event.id} />
                <textarea
                  name="reason"
                  required
                  rows={3}
                  placeholder="Was stimmt hier nicht?"
                  className={`${field} text-sm`}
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
        </aside>
      </div>
    </div>
  )
}
