import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import EventDetail from '@/components/EventDetail'
import { getEvent, eventTitle } from '@/lib/events'
import { formatFull } from '@/lib/format'

export const dynamic = 'force-dynamic'

type Props = { params: Promise<{ id: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params
  const event = await getEvent(id)
  if (!event || event.visibility === 'link') return { title: 'Termin nicht gefunden' }

  return {
    title: `${eventTitle(event)} · ${event.place_name}`,
    description: `${formatFull(event.starts_at)} bei ${event.place_name}. Sag zu und mach mit.`,
  }
}

export default async function EventPage({ params }: Props) {
  const { id } = await params
  const event = await getEvent(id)

  // Private Termine sind ausschliesslich ueber ihren Einladungslink erreichbar
  // und tauchen unter dieser Adresse gar nicht erst auf (KONZEPT.md E6).
  if (!event || event.visibility === 'link') notFound()

  return <EventDetail event={event} />
}
