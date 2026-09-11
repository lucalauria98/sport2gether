import { notFound } from 'next/navigation'
import EventDetail from '@/components/EventDetail'
import { getEventBySlug } from '@/lib/events'

export const dynamic = 'force-dynamic'

/**
 * Einladungslink (KONZEPT.md E6).
 *
 * Der wichtigste Wachstumskanal: das Event wandert als Link in eine bestehende
 * WhatsApp-Gruppe. Deshalb ist diese Seite ohne Anmeldung lesbar, und die
 * Anmeldung kommt erst beim Zusagen.
 */
export const metadata = { title: 'Einladung', robots: { index: false, follow: false } }

export default async function InvitePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const event = await getEventBySlug(slug)
  if (!event) notFound()

  return <EventDetail event={event} />
}
