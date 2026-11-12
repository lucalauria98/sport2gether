import type { Metadata } from 'next'
import LegalPage from '@/components/LegalPage'
import { loadLegal } from '@/lib/legal'

export const metadata: Metadata = { title: 'Datenschutzerklärung' }

export default function Page() {
  return <LegalPage doc={loadLegal('datenschutz')} />
}
