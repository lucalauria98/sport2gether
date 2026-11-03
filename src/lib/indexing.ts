/**
 * Duerfen Suchmaschinen die Seiten aufnehmen?
 *
 * Standard: nein. Erst mit ALLOW_INDEXING=true (zum oeffentlichen Start, wenn
 * Impressum und Datenschutz stehen) greift das Verhalten aus Leitsatz L5.
 */
export function indexingAllowed(value: string | undefined = process.env.ALLOW_INDEXING): boolean {
  return (value ?? '').trim().toLowerCase() === 'true'
}
