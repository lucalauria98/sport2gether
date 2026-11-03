/**
 * Der Name der App, an genau einer Stelle.
 *
 * Der endgueltige Name steht noch nicht fest. Bis dahin laeuft alles unter
 * einem Platzhalter. Umbenennen heisst spaeter: Umgebungsvariablen aendern
 * (NEXT_PUBLIC_APP_NAME usw.) und neu deployen, keine Codeaenderung.
 * Sonst steht der Name nirgends im Code.
 *
 * Was beim Umbenennen NICHT hier steht und extra angefasst werden muss:
 *   - die Domain und die DNS-Eintraege beim Versanddienst
 *   - MAIL_FROM (faellt ohne Angabe auf den Namen zurueck) und APP_URL
 *   - der Name des Supabase-Projekts (nur kosmetisch)
 *   - gedruckte QR-Codes, falls schon welche haengen
 *
 * Solange noch keine QR-Codes gedruckt sind und niemand den Namen kennt,
 * kostet eine Umbenennung Minuten. Danach wird sie teuer.
 */

// Wichtig: NEXT_PUBLIC_-Variablen muessen mit ihrem vollen Namen stehen
// (kein process.env[name]), sonst setzt Next.js sie beim Build nicht ein.
export const APP_NAME = process.env.NEXT_PUBLIC_APP_NAME || 'trovafit'

/**
 * Ein Teil des Namens wird im Logo farbig gesetzt. Leer lassen, wenn der
 * Name das nicht hergibt, dann steht er einfarbig da. Ohne Angabe gilt
 * 'fit', und nur wenn der Name gar nicht gesetzt ist; bei eigenem Namen ohne
 * eigenen Akzent bleibt das Logo einfarbig.
 */
export const APP_NAME_ACCENT =
  process.env.NEXT_PUBLIC_APP_NAME_ACCENT ??
  (process.env.NEXT_PUBLIC_APP_NAME ? '' : 'fit')

/** Steht hinter dem Namen im Seitentitel. */
export const APP_TAGLINE =
  process.env.NEXT_PUBLIC_APP_TAGLINE || 'nicht mehr allein trainieren'

/**
 * Der Satz, der die Haltung traegt. Er sagt in sieben Woertern, was die
 * Leitsaetze L1 und L2 und die Warteliste aus E12 gemeinsam bedeuten.
 */
export const APP_CLAIM =
  process.env.NEXT_PUBLIC_APP_CLAIM || 'Es ist immer Platz für einen mehr.'

/**
 * Die oeffentliche Adresse. In der Entwicklung localhost, in Produktion die
 * eigene Domain. Wird fuer Anmeldelinks, das Teilen von Terminen und die
 * Wegweiser fuer Suchmaschinen gebraucht.
 */
export const APP_URL = (process.env.APP_URL ?? 'http://localhost:3000').replace(/\/$/, '')

export const APP_DESCRIPTION =
  'Finde Sportplätze, Bolzplätze, Outdoor-Gyms und Spielplätze in deiner Nähe und verabrede dich dort mit anderen.'

/** Zerlegt den Namen fuer das Logo in drei Teile: vor, Akzent, nach. */
export function brandParts(): [string, string, string] {
  if (!APP_NAME_ACCENT) return [APP_NAME, '', '']
  const i = APP_NAME.indexOf(APP_NAME_ACCENT)
  if (i < 0) return [APP_NAME, '', '']
  return [
    APP_NAME.slice(0, i),
    APP_NAME_ACCENT,
    APP_NAME.slice(i + APP_NAME_ACCENT.length),
  ]
}
