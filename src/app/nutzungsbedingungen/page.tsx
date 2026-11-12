import type { Metadata } from 'next'
import LegalPage from '@/components/LegalPage'
import { loadLegal } from '@/lib/legal'

export const metadata: Metadata = { title: 'Nutzungsbedingungen' }

export default function Page() {
  return <LegalPage doc={loadLegal('nutzungsbedingungen')} />
}
