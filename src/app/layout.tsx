import type { Metadata } from 'next'
import Link from 'next/link'
import { currentUser } from '@/lib/auth'
import { unreadCount } from '@/lib/notify'
import { signOutAction } from '@/lib/actions'
import './globals.css'
import { indexingAllowed } from '@/lib/indexing'
import { APP_DESCRIPTION, APP_NAME, APP_TAGLINE, brandParts } from '@/lib/brand'

// Pro Anfrage, damit ALLOW_INDEXING zur Laufzeit gilt (der Layout liest ohnehin Cookies).
export function generateMetadata(): Metadata {
  return {
    title: {
      default: `${APP_NAME} — ${APP_TAGLINE}`,
      template: `%s · ${APP_NAME}`,
    },
    description: APP_DESCRIPTION,
    // Ohne ALLOW_INDEXING=true tragen alle Seiten noindex.
    ...(indexingAllowed() ? {} : { robots: { index: false, follow: false } }),
  }
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const user = await currentUser()
  const unread = user ? await unreadCount(user.id) : 0
  const [before, accent, after] = brandParts()

  return (
    <html lang="de">
      <body className="min-h-full">
        <header className="sticky top-0 z-30 border-b border-line bg-surface/90 backdrop-blur">
          <div className="mx-auto flex max-w-6xl items-center gap-4 px-4 py-3">
            <Link href="/" className="text-lg font-bold tracking-tight">
              {before}
              <span className="text-brand">{accent}</span>
              {after}
            </Link>

            <nav className="ml-auto flex items-center gap-1 text-sm">
              <Link
                href="/"
                className="rounded-lg px-3 py-2 text-muted transition hover:bg-canvas hover:text-ink"
              >
                Karte
              </Link>
              <Link
                href="/events/neu"
                className="rounded-lg px-3 py-2 text-muted transition hover:bg-canvas hover:text-ink"
              >
                Termin anlegen
              </Link>
              <Link
                href="/orte/neu"
                className="hidden rounded-lg px-3 py-2 text-muted transition hover:bg-canvas hover:text-ink sm:block"
              >
                Ort eintragen
              </Link>

              {user ? (
                <>
                  <Link
                    href="/benachrichtigungen"
                    className="relative rounded-lg px-3 py-2 text-muted transition hover:bg-canvas hover:text-ink"
                    aria-label="Posteingang"
                    title="Posteingang"
                  >
                    <span aria-hidden>🔔</span>
                    {unread > 0 && (
                      <span className="absolute -top-0.5 -right-0.5 rounded-full bg-brand px-1.5 text-[10px] font-semibold text-white">
                        {unread > 99 ? '99+' : unread}
                      </span>
                    )}
                  </Link>
                  <Link
                    href="/profil"
                    className="rounded-lg px-3 py-2 font-medium transition hover:bg-canvas"
                  >
                    {user.display_name}
                  </Link>
                  <form action={signOutAction}>
                    <button
                      type="submit"
                      className="rounded-lg px-3 py-2 text-muted transition hover:bg-canvas hover:text-ink"
                    >
                      Abmelden
                    </button>
                  </form>
                </>
              ) : (
                <Link
                  href="/anmelden"
                  className="rounded-lg bg-brand px-3 py-2 font-medium text-white transition hover:bg-brand-dark"
                >
                  Anmelden
                </Link>
              )}
            </nav>
          </div>
        </header>

        <main className="mx-auto max-w-6xl px-4 py-6">{children}</main>

        <footer className="mx-auto max-w-6xl px-4 py-10 text-xs text-muted">
          <p>
            Kartendaten von{' '}
            <a
              className="underline"
              href="https://www.openstreetmap.org/copyright"
              target="_blank"
              rel="noreferrer"
            >
              OpenStreetMap
            </a>
            , Lizenz ODbL. Ab 16 Jahren.
          </p>
          <nav className="mt-2 flex flex-wrap gap-x-4 gap-y-1" aria-label="Rechtliches">
            <Link className="underline" href="/impressum">
              Impressum
            </Link>
            <Link className="underline" href="/datenschutz">
              Datenschutz
            </Link>
            <Link className="underline" href="/nutzungsbedingungen">
              Nutzungsbedingungen
            </Link>
          </nav>
        </footer>
      </body>
    </html>
  )
}
