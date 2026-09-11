'use client'

import { useRouter } from 'next/navigation'
import SearchBox from './SearchBox'

/** Ort per Suche waehlen, dann weiter zum Terminformular. */
export default function PlacePicker({ activity }: { activity?: string }) {
  const router = useRouter()
  return (
    <SearchBox
      mode="places"
      autoFocus
      placeholder="Wo? Ort oder Straße eingeben …"
      onPickPlace={(p) => {
        const params = new URLSearchParams({ place: p.id })
        if (activity) params.set('activity', activity)
        router.push(`/events/neu?${params}`)
      }}
    />
  )
}
