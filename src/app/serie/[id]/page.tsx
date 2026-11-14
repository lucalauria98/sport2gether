import { notFound, redirect } from 'next/navigation'
import { UUID_RE } from '@/lib/api-v1'
import { seriesTarget } from '@/lib/series'

export const dynamic = 'force-dynamic'

export const metadata = { title: 'Serie', robots: { index: false, follow: false } }

/**
 * Feste Adresse einer Serie (KONZEPT.md E17, E13).
 *
 * Ziel der QR-Codes auf Aushaengen, etwa im Fitnessstudio. Ein Aushang haengt
 * wochenlang, deshalb fuehrt die Adresse immer zum laufenden oder naechsten
 * Termin. Bei einer Serie "nur mit Link" ist diese Adresse genauso geheim wie
 * der Einladungslink selbst und fuehrt auch dorthin.
 */
export default async function SeriesPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const target = UUID_RE.test(id) ? await seriesTarget(id) : null
  if (!target) notFound()
  redirect(target)
}
