/**
 * Zwei feste Listen (KONZEPT.md E4), bewusst getrennt:
 *
 *   FEATURES    = Ausstattung. Was an einem Ort STEHT. Fussballplatz, Wiese,
 *                 Treffpunkt. Wird beim OSM-Import zugeordnet und filtert die
 *                 Karte.
 *   ACTIVITIES  = Aktivitaeten. Was Menschen TUN. Joggen, Mountainbiken,
 *                 Yoga. Steht im Profil ("Was machst du?") und als Vorschlag
 *                 beim Anlegen eines Termins.
 *
 * Wo sich beides deckt, ist der Schluessel identisch (fussball, laufen, ...),
 * damit Filter und Abos spaeter ueber beide Listen hinweg funktionieren.
 * Fuer Aktivitaeten ohne Bauwerk (Joggen, Radfahren, Wandern) gibt es die
 * Ausstattung "Treffpunkt" und "Laufstrecke".
 *
 * Beide Listen sind fest und nicht frei eingebbar. Freitext wuerde die
 * Filterbarkeit sofort zerstoeren. Fehlt etwas, wird es hier zentral ergaenzt
 * und wirkt sofort fuer alle. Nutzer koennen Ergaenzungen vorschlagen
 * (activity_suggestion).
 */

export type Feature = {
  key: string
  label: string
  emoji: string
  /** Farbe fuer die Kartenmarkierung */
  color: string
  /** Typischerweise kostenpflichtig (KONZEPT.md E5) */
  paid?: boolean
  /** Erst hinter "mehr" in der Filterleiste zeigen */
  secondary?: boolean
}

export const FEATURES: readonly Feature[] = [
  { key: 'fussball', label: 'Fußball', emoji: '⚽', color: '#16a34a' },
  { key: 'basketball', label: 'Basketball', emoji: '🏀', color: '#ea580c' },
  { key: 'volleyball', label: 'Volleyball', emoji: '🏐', color: '#0891b2' },
  { key: 'beachvolleyball', label: 'Beachvolleyball', emoji: '🏖️', color: '#d97706' },
  { key: 'tennis', label: 'Tennis', emoji: '🎾', color: '#65a30d' },
  { key: 'tischtennis', label: 'Tischtennis', emoji: '🏓', color: '#dc2626' },
  { key: 'outdoor_gym', label: 'Outdoor-Gym', emoji: '💪', color: '#be123c' },
  { key: 'skaten', label: 'Skaten', emoji: '🛹', color: '#4b5563' },
  { key: 'laufen', label: 'Laufbahn', emoji: '🏃', color: '#059669' },
  { key: 'laufstrecke', label: 'Laufstrecke', emoji: '🛤️', color: '#047857' },
  { key: 'treffpunkt', label: 'Treffpunkt', emoji: '📍', color: '#2563eb' },
  { key: 'spielplatz', label: 'Spielplatz', emoji: '🧒', color: '#f43f5e' },
  { key: 'wiese', label: 'Wiese', emoji: '🌳', color: '#22c55e' },
  { key: 'schwimmen', label: 'Badestelle', emoji: '🏊', color: '#0ea5e9' },
  { key: 'badminton', label: 'Badminton', emoji: '🏸', color: '#7c3aed', secondary: true },
  { key: 'handball', label: 'Handball', emoji: '🤾', color: '#0284c7', secondary: true },
  { key: 'bmx', label: 'BMX', emoji: '🚵', color: '#78350f', secondary: true },
  { key: 'mtb_trail', label: 'MTB-Strecke', emoji: '⛰️', color: '#7c2d12', secondary: true },
  { key: 'wanderweg', label: 'Wanderweg', emoji: '🥾', color: '#92400e', secondary: true },
  { key: 'klettern', label: 'Kletterwand', emoji: '🧗', color: '#a16207', secondary: true },
  { key: 'boule', label: 'Boulebahn', emoji: '🎯', color: '#9333ea', secondary: true },
  { key: 'frisbee', label: 'Discgolf', emoji: '🥏', color: '#f59e0b', secondary: true },
  { key: 'parkour', label: 'Parkour', emoji: '🤸', color: '#525252', secondary: true },
  { key: 'schach', label: 'Schach', emoji: '♟️', color: '#1f2937', secondary: true },
  { key: 'yoga', label: 'Yoga-Platz', emoji: '🧘', color: '#c026d3', secondary: true },
  { key: 'radfahren', label: 'Radstrecke', emoji: '🚲', color: '#0d9488', secondary: true },
  { key: 'schwimmbad', label: 'Schwimmbad', emoji: '🏊‍♀️', color: '#0369a1', paid: true, secondary: true },
  { key: 'fitnessstudio', label: 'Fitnessstudio', emoji: '🏋️', color: '#9f1239', paid: true, secondary: true },
  { key: 'golf', label: 'Golfplatz', emoji: '⛳', color: '#15803d', paid: true, secondary: true },
  { key: 'minigolf', label: 'Minigolf', emoji: '🏌️', color: '#4d7c0f', paid: true, secondary: true },
  { key: 'bowling', label: 'Bowling', emoji: '🎳', color: '#6d28d9', paid: true, secondary: true },
  { key: 'eislaufen', label: 'Eisbahn', emoji: '⛸️', color: '#0891b2', paid: true, secondary: true },
  { key: 'tanzen', label: 'Tanzfläche', emoji: '💃', color: '#db2777', paid: true, secondary: true },
  { key: 'reiten', label: 'Reitplatz', emoji: '🐎', color: '#7c2d12', secondary: true },
] as const

/**
 * Kategorien (KONZEPT.md E23): Die App ist fuer Freizeit allgemein, nicht
 * nur fuer Sport. Jede Aktivitaet gehoert zu genau einer Kategorie, ein
 * Termin mit frei eingetragener Aktivitaet bekommt seine Kategorie beim
 * Anlegen. Gegenden und die Startseite filtern danach.
 */
export type Category = { key: string; label: string; emoji: string }

export const CATEGORIES: readonly Category[] = [
  { key: 'sport', label: 'Sport', emoji: '⚽' },
  { key: 'essen', label: 'Kaffee und Essen', emoji: '☕' },
  { key: 'spiele', label: 'Spiele', emoji: '🎲' },
  { key: 'kultur', label: 'Kultur und Ausgehen', emoji: '🎭' },
  { key: 'draussen', label: 'Draußen', emoji: '🌳' },
  { key: 'glaube', label: 'Glaube', emoji: '🙏' },
  { key: 'lernen', label: 'Sprachen und Lernen', emoji: '💬' },
  { key: 'kreativ', label: 'Kreativ und Musik', emoji: '🎨' },
  { key: 'familie', label: 'Familie und Kinder', emoji: '🧸' },
] as const

export type Activity = { key: string; label: string; emoji: string; category: string }

/** Sportarten, alle in der Kategorie Sport ausser den hier genannten. */
const SPORT_ACTIVITIES: readonly Omit<Activity, 'category'>[] = [
  { key: 'fussball', label: 'Fußball', emoji: '⚽' },
  { key: 'basketball', label: 'Basketball', emoji: '🏀' },
  { key: 'volleyball', label: 'Volleyball', emoji: '🏐' },
  { key: 'beachvolleyball', label: 'Beachvolleyball', emoji: '🏖️' },
  { key: 'tennis', label: 'Tennis', emoji: '🎾' },
  { key: 'tischtennis', label: 'Tischtennis', emoji: '🏓' },
  { key: 'badminton', label: 'Badminton', emoji: '🏸' },
  { key: 'handball', label: 'Handball', emoji: '🤾' },
  { key: 'laufen', label: 'Laufen und Joggen', emoji: '🏃' },
  { key: 'walking', label: 'Walking und Spazieren', emoji: '🚶' },
  { key: 'wandern', label: 'Wandern', emoji: '🥾' },
  { key: 'radfahren', label: 'Radfahren und Rennrad', emoji: '🚲' },
  { key: 'mtb', label: 'Mountainbiken', emoji: '⛰️' },
  { key: 'bmx', label: 'BMX', emoji: '🚵' },
  { key: 'skaten', label: 'Skaten', emoji: '🛹' },
  { key: 'inlineskaten', label: 'Inlineskaten', emoji: '🛼' },
  { key: 'outdoor_gym', label: 'Calisthenics und Outdoor-Gym', emoji: '💪' },
  { key: 'fitness', label: 'Fitness und Krafttraining', emoji: '🏋️' },
  { key: 'yoga', label: 'Yoga', emoji: '🧘' },
  { key: 'klettern', label: 'Bouldern und Klettern', emoji: '🧗' },
  { key: 'parkour', label: 'Parkour', emoji: '🤸' },
  { key: 'schwimmen', label: 'Schwimmen', emoji: '🏊' },
  { key: 'sup', label: 'SUP und Kanu', emoji: '🛶' },
  { key: 'boule', label: 'Boule', emoji: '🎯' },
  { key: 'frisbee', label: 'Frisbee und Discgolf', emoji: '🥏' },
  { key: 'spikeball', label: 'Spikeball', emoji: '🟡' },
  { key: 'slackline', label: 'Slackline', emoji: '🪢' },
  { key: 'schach', label: 'Schach', emoji: '♟️' },
  { key: 'tanzen', label: 'Tanzen', emoji: '💃' },
  { key: 'golf', label: 'Golf und Minigolf', emoji: '⛳' },
  { key: 'bowling', label: 'Bowling', emoji: '🎳' },
  { key: 'eislaufen', label: 'Eislaufen', emoji: '⛸️' },
] as const

const NOT_SPORT: Record<string, string> = { walking: 'draussen', wandern: 'draussen', schach: 'spiele' }

/** Freizeit ausser Sport (E23). Schluessel einmalig, auch gegenueber Sport. */
const LEISURE_ACTIVITIES: readonly Activity[] = [
  { key: 'kaffee', label: 'Kaffee', emoji: '☕', category: 'essen' },
  { key: 'fruehstueck', label: 'Frühstück und Brunch', emoji: '🥐', category: 'essen' },
  { key: 'essen_gehen', label: 'Essen gehen', emoji: '🍽️', category: 'essen' },
  { key: 'kochen', label: 'Zusammen kochen', emoji: '🍳', category: 'essen' },
  { key: 'feierabendbier', label: 'Feierabendbier', emoji: '🍺', category: 'essen' },
  { key: 'brettspiele', label: 'Brettspiele', emoji: '🎲', category: 'spiele' },
  { key: 'karten', label: 'Karten spielen', emoji: '🃏', category: 'spiele' },
  { key: 'quiz', label: 'Quiz und Pubquiz', emoji: '❓', category: 'spiele' },
  { key: 'videospiele', label: 'Videospiele', emoji: '🎮', category: 'spiele' },
  { key: 'kino', label: 'Kino', emoji: '🎬', category: 'kultur' },
  { key: 'konzert', label: 'Konzert', emoji: '🎵', category: 'kultur' },
  { key: 'museum', label: 'Museum und Ausstellung', emoji: '🖼️', category: 'kultur' },
  { key: 'theater', label: 'Theater', emoji: '🎭', category: 'kultur' },
  { key: 'ausgehen', label: 'Ausgehen und Party', emoji: '🪩', category: 'kultur' },
  { key: 'picknick', label: 'Picknick', emoji: '🧺', category: 'draussen' },
  { key: 'grillen', label: 'Grillen', emoji: '🔥', category: 'draussen' },
  { key: 'gassi', label: 'Gassi gehen', emoji: '🐕', category: 'draussen' },
  { key: 'gebet', label: 'Gebet und Andacht', emoji: '🙏', category: 'glaube' },
  { key: 'glaubensgespraech', label: 'Glaubensgespräch und Lesekreis', emoji: '📖', category: 'glaube' },
  { key: 'meditation', label: 'Meditation', emoji: '🕯️', category: 'glaube' },
  { key: 'sprachtausch', label: 'Sprachtausch', emoji: '🗣️', category: 'lernen' },
  { key: 'lerngruppe', label: 'Lerngruppe', emoji: '📚', category: 'lernen' },
  { key: 'buchclub', label: 'Buchclub', emoji: '📕', category: 'lernen' },
  { key: 'coworking', label: 'Coworking', emoji: '💻', category: 'lernen' },
  { key: 'musik', label: 'Musik machen', emoji: '🎸', category: 'kreativ' },
  { key: 'singen', label: 'Singen und Chor', emoji: '🎤', category: 'kreativ' },
  { key: 'malen', label: 'Malen und Zeichnen', emoji: '🎨', category: 'kreativ' },
  { key: 'handarbeit', label: 'Stricken und Handarbeit', emoji: '🧶', category: 'kreativ' },
  { key: 'fotografie', label: 'Fotografieren', emoji: '📷', category: 'kreativ' },
  { key: 'spielplatz', label: 'Spielplatz-Treffen', emoji: '🧒', category: 'familie' },
  { key: 'krabbelgruppe', label: 'Krabbelgruppe', emoji: '👶', category: 'familie' },
  { key: 'familienausflug', label: 'Familienausflug', emoji: '🚸', category: 'familie' },
]

export const ACTIVITIES: readonly Activity[] = [
  ...SPORT_ACTIVITIES.map((a) => ({ ...a, category: NOT_SPORT[a.key] ?? 'sport' })),
  ...LEISURE_ACTIVITIES,
]

const CATEGORY_BY_KEY = new Map(CATEGORIES.map((c) => [c.key, c]))

export function isCategoryKey(key: string): boolean {
  return CATEGORY_BY_KEY.has(key)
}

export function categoryLabel(key: string): string {
  return CATEGORY_BY_KEY.get(key)?.label ?? key
}

/** Kategorie einer Aktivitaet, null wenn sie nicht in der Liste steht. */
export function categoryOf(activityKey: string | null): string | null {
  return activityKey ? (ACTIVITY_BY_KEY.get(activityKey)?.category ?? null) : null
}

const FEATURE_BY_KEY = new Map(FEATURES.map((f) => [f.key, f]))
const ACTIVITY_BY_KEY = new Map(ACTIVITIES.map((a) => [a.key, a]))

export function feature(key: string): Feature | undefined {
  return FEATURE_BY_KEY.get(key)
}

export function featureLabel(key: string): string {
  return FEATURE_BY_KEY.get(key)?.label ?? key
}

export function isFeatureKey(key: string): boolean {
  return FEATURE_BY_KEY.has(key)
}

export function activityLabel(key: string): string {
  return ACTIVITY_BY_KEY.get(key)?.label ?? key
}

/**
 * Freitext einer Termin-Aktivitaet auf einen Schluessel abbilden, fuer Abos.
 * "Fußball" -> fussball, "fussball" -> fussball, "Bierpong" -> null.
 */
export function activityKeyFromText(text: string): string | null {
  const t = text.trim().toLowerCase()
  if (!t) return null
  if (ACTIVITY_BY_KEY.has(t)) return t
  for (const a of ACTIVITIES) {
    if (a.label.toLowerCase() === t) return a.key
    for (const part of a.label.toLowerCase().split(' und ')) {
      if (part.trim() === t) return a.key
    }
  }
  for (const f of FEATURES) if (f.label.toLowerCase() === t) return f.key
  return null
}

export function isActivityKey(key: string): boolean {
  return ACTIVITY_BY_KEY.has(key)
}

/**
 * Welche Ausstattung zu einer Aktivitaet passt. Fuer den Kartenfilter nach
 * Profil: wer "Laufen und Joggen" angegeben hat, sieht Laufbahnen,
 * Laufstrecken und Treffpunkte.
 */
const ACTIVITY_FEATURES: Record<string, string[]> = {
  laufen: ['laufen', 'laufstrecke', 'treffpunkt'],
  walking: ['laufstrecke', 'wanderweg', 'treffpunkt', 'wiese'],
  wandern: ['wanderweg', 'treffpunkt'],
  radfahren: ['radfahren', 'treffpunkt'],
  mtb: ['mtb_trail', 'treffpunkt'],
  inlineskaten: ['skaten', 'laufstrecke'],
  fitness: ['outdoor_gym', 'fitnessstudio'],
  sup: ['schwimmen', 'treffpunkt'],
  spikeball: ['wiese', 'beachvolleyball'],
  slackline: ['wiese', 'treffpunkt'],
  golf: ['golf', 'minigolf'],
  tanzen: ['tanzen', 'wiese'],
}

export function featuresForActivity(activityKey: string): string[] {
  const mapped = ACTIVITY_FEATURES[activityKey]
  if (mapped) return mapped.filter((k) => FEATURE_BY_KEY.has(k))
  return FEATURE_BY_KEY.has(activityKey) ? [activityKey] : []
}

/**
 * Aktivitaeten, die zur Ausstattung eines Ortes passen. Nur ein Vorschlag
 * fuer das Formular: die Aktivitaet bleibt frei (E4), Yoga auf dem
 * Fussballplatz ist erlaubt.
 */
export function activitiesForFeatures(features: string[]): Activity[] {
  return ACTIVITIES.filter((a) => featuresForActivity(a.key).some((f) => features.includes(f)))
}

/** Ausstattungen fuer die erste Reihe der Filterleiste. */
export const PRIMARY_FEATURES = FEATURES.filter((f) => !f.secondary)
export const SECONDARY_FEATURES = FEATURES.filter((f) => f.secondary)

/** Farbe fuer die Kartenmarkierung. Erste bekannte Ausstattung gewinnt. */
export function colorForFeatures(features: string[]): string {
  for (const f of features) {
    const hit = FEATURE_BY_KEY.get(f)
    if (hit) return hit.color
  }
  return '#64748b'
}

// ---------------------------------------------------------------------------
// Zuordnung von OpenStreetMap nach unserer festen Liste
// ---------------------------------------------------------------------------

/** sport=* aus OSM auf unsere Ausstattung. */
const SPORT_MAP: Record<string, string> = {
  soccer: 'fussball',
  football: 'fussball',
  multi: 'fussball',
  basketball: 'basketball',
  volleyball: 'volleyball',
  beachvolleyball: 'beachvolleyball',
  tennis: 'tennis',
  table_tennis: 'tischtennis',
  badminton: 'badminton',
  handball: 'handball',
  skateboard: 'skaten',
  inline_skating: 'skaten',
  roller_skating: 'skaten',
  bmx: 'bmx',
  mtb: 'mtb_trail',
  fitness: 'outdoor_gym',
  calisthenics: 'outdoor_gym',
  exercise: 'outdoor_gym',
  weightlifting: 'outdoor_gym',
  gymnastics: 'outdoor_gym',
  running: 'laufen',
  athletics: 'laufen',
  climbing: 'klettern',
  bouldering: 'klettern',
  climbing_adventure: 'klettern',
  swimming: 'schwimmen',
  cycling: 'radfahren',
  yoga: 'yoga',
  boules: 'boule',
  petanque: 'boule',
  disc_golf: 'frisbee',
  ultimate: 'frisbee',
  parkour: 'parkour',
  chess: 'schach',
  golf: 'golf',
  miniature_golf: 'minigolf',
  bowling: 'bowling',
  ice_skating: 'eislaufen',
  ice_hockey: 'eislaufen',
  dance: 'tanzen',
  equestrian: 'reiten',
  horse_racing: 'reiten',
}

/** leisure=* aus OSM auf unsere Ausstattung, wenn kein sport-Tag da ist. */
const LEISURE_MAP: Record<string, string> = {
  playground: 'spielplatz',
  skatepark: 'skaten',
  fitness_station: 'outdoor_gym',
  fitness_centre: 'fitnessstudio',
  track: 'laufen',
  swimming_area: 'schwimmen',
  water_park: 'schwimmbad',
  swimming_pool: 'schwimmbad',
  golf_course: 'golf',
  miniature_golf: 'minigolf',
  bowling_alley: 'bowling',
  ice_rink: 'eislaufen',
  dance: 'tanzen',
  horse_riding: 'reiten',
  park: 'wiese',
  common: 'wiese',
}

export type OsmTags = Record<string, string>

/**
 * Leitet die Ausstattung aus OSM-Tags ab.
 * Ein Objekt kann mehrere sport-Werte tragen, getrennt durch Semikolon.
 */
/** sport-Werte eines Objekts, die wir nicht kennen. Fuer den Import-Bericht. */
export function unknownSports(tags: OsmTags): string[] {
  const sport = tags['sport']
  if (!sport) return []
  return sport
    .split(';')
    .map((s) => s.trim().toLowerCase())
    .filter((s) => s && !SPORT_MAP[s])
}

export function featuresFromOsmTags(tags: OsmTags): string[] {
  const out = new Set<string>()

  const leisure = tags['leisure']

  const sport = tags['sport']
  const sportListed = Boolean(sport)
  if (sport) {
    for (const raw of sport.split(';')) {
      const hit = SPORT_MAP[raw.trim().toLowerCase()]
      if (hit) out.add(hit)
    }
  }

  // Ein Fitnessstudio bleibt ein Fitnessstudio, auch wenn sport=fitness dran steht.
  if (leisure === 'fitness_centre') {
    out.delete('outdoor_gym')
    out.add('fitnessstudio')
  } else if (leisure) {
    const hit = LEISURE_MAP[leisure]
    if (hit) out.add(hit)
  }

  // Ein Spielfeld OHNE sport-Tag ist in Deutschland fast immer ein Bolzplatz.
  // Traegt es eine Sportart, die wir nicht kennen, bleibt es leer. Sonst
  // wuerde aus jedem Reitplatz und jeder Schiessanlage ein Fussballplatz.
  if (leisure === 'pitch' && out.size === 0 && !sportListed) out.add('fussball')

  // Sportanlagen ohne sport-Tag bleiben ohne Ausstattung. Raten waere
  // schlechter als eine Luecke, die Nutzer fuellen koennen (KONZEPT.md E2).
  return [...out]
}

/** Ist der Ort laut Tags typischerweise kostenpflichtig? (KONZEPT.md E5) */
export function isPaidFromOsmTags(tags: OsmTags, features: string[]): boolean {
  if (tags['fee'] === 'yes') return true
  if (tags['fee'] === 'no') return false
  return features.some((f) => FEATURE_BY_KEY.get(f)?.paid)
}

// ---------------------------------------------------------------------------
// Zugaenglichkeit: oeffentlich, Schule, Verein, kommerziell
// ---------------------------------------------------------------------------

export type AccessLevel = 'public' | 'school' | 'club' | 'commercial'

export const ACCESS_LEVELS: { key: AccessLevel; label: string; hint: string }[] = [
  { key: 'public', label: 'Öffentlich', hint: 'Frei zugänglich, einfach hingehen' },
  { key: 'school', label: 'Schulhof', hint: 'Schulgelände, oft nur außerhalb der Schulzeit' },
  { key: 'club', label: 'Vereinsgelände', hint: 'Gehört einem Verein, meist nur für Mitglieder' },
  { key: 'commercial', label: 'Kostenpflichtig', hint: 'Kommerzieller Betreiber, Eintritt' },
]

export function accessLabel(key: string): string {
  return ACCESS_LEVELS.find((a) => a.key === key)?.label ?? key
}

/**
 * Erkennt Vereinsnamen. Deutsche Sportvereine tragen ihn fast immer im Namen:
 * "e.V.", "SV Musterstadt", "TSV", "Turnverein", "Tennisclub", "Schuetzen".
 * Wortgrenzen und Punkte sind wichtig, sonst trifft "SC" auch "Schule".
 */
const CLUB_NAME =
  /(\be\.\s?V\.?|\bVerein|Turnverein|Sportverein|Turngemeinde|Turnerschaft|Schützen|Spielvereinigung|\bSpvgg?\b|\bSV\b|\bTSV\b|\bTSG\b|\bTV\b|\bFC\b|\bSC\b|\bVfB\b|\bVfL\b|\bVfR\b|\bDJK\b|\bETuS\b|\bRTHC\b|Tennisclub|Tennis-Club|Tennisverein|Golfclub|Golf-Club|Reitverein|Reiterverein|Reitclub|\bRV\b|Ruderclub|Ruderverein|Kanuclub|Hockeyclub|Yachtclub)/i

const SCHOOL_NAME =
  /(schule\b|schulzentrum|gymnasium|gesamtschule|realschule|hauptschule|grundschule|förderschule|berufskolleg|\bkolleg\b|universität|universitaet|hochschule|\bcampus\b)/i

/**
 * Wie zugaenglich ist ein Ort? Reihenfolge der Signale:
 *   1. Schule als Gelaendeart oder im Namen
 *   2. Verein ueber OSM-Tags (club, operator:type) oder Namensmuster
 *   3. Kostenpflichtig
 *   4. sonst oeffentlich
 *
 * Absichtlich vorsichtig: `access=private` fliegt schon frueher raus, hier geht
 * es um Plaetze, die formal offen wirken, es aber praktisch nicht sind.
 */
export function accessLevelFrom(
  tags: OsmTags,
  opts: { parentKind?: string; name?: string; isPaid?: boolean } = {},
): AccessLevel {
  const name = opts.name ?? tags['name'] ?? ''
  const kind = opts.parentKind ?? ''

  if (kind === 'school' || kind === 'university' || kind === 'college') return 'school'
  if (tags['amenity'] === 'school' || tags['amenity'] === 'university') return 'school'
  if (SCHOOL_NAME.test(name)) return 'school'

  if (tags['club']) return 'club'
  if (tags['operator:type'] === 'club') return 'club'
  if (CLUB_NAME.test(name)) return 'club'
  if (CLUB_NAME.test(tags['operator'] ?? '')) return 'club'

  if (opts.isPaid || tags['fee'] === 'yes') return 'commercial'

  // access=permissive heisst geduldet, nicht oeffentlich gewidmet. Reicht uns.
  return 'public'
}

/** Name einer umgebenden Flaeche, wenn OSM keinen liefert. */
export function parentKindLabel(kind: string): string {
  if (kind === 'sports_centre') return 'Sportanlage'
  if (kind === 'recreation_ground') return 'Freizeitgelände'
  if (kind === 'park') return 'Park'
  if (kind === 'water_park' || kind === 'swimming_pool') return 'Schwimmbad'
  if (kind === 'stadium') return 'Stadion'
  if (kind === 'school') return 'Schulgelände'
  if (kind === 'university' || kind === 'college') return 'Hochschulgelände'
  if (kind === 'horse_riding') return 'Reitanlage'
  return 'Anlage'
}

/**
 * Name fuer einen Sammelort aus mehreren gleichartigen Objekten.
 * Elf Tennisplaetze sind eine Tennisanlage, nicht "Tennisplatz".
 */
const CLUSTER_LABEL: Record<string, string> = {
  tennis: 'Tennisanlage',
  tischtennis: 'Tischtennisplatten',
  outdoor_gym: 'Outdoor-Gym',
  spielplatz: 'Spielplatz',
  fussball: 'Bolzplätze',
  basketball: 'Basketballplätze',
  boule: 'Bouleanlage',
  beachvolleyball: 'Beachvolleyballanlage',
  volleyball: 'Volleyballfelder',
  schach: 'Schachfelder',
  laufen: 'Sportplatz',
  skaten: 'Skateanlage',
  reiten: 'Reitanlage',
}

export function clusterLabel(feature: string): string | undefined {
  return CLUSTER_LABEL[feature]
}

/**
 * Deutscher Typname fuer die Namensbildung.
 * Nur 36 von 270 Orten im Startgebiet haben in OSM einen Namen, siehe
 * KONZEPT.md Abschnitt 5. Fuer den Rest bauen wir den Namen selbst.
 */
export function osmTypeLabel(tags: OsmTags): string {
  const leisure = tags['leisure']
  const sport = (tags['sport'] ?? '').split(';')[0]?.trim().toLowerCase()

  if (leisure === 'playground') return 'Spielplatz'
  if (leisure === 'skatepark') return 'Skatepark'
  if (leisure === 'fitness_station') return 'Outdoor-Gym'
  if (leisure === 'fitness_centre') return 'Fitnessstudio'
  if (leisure === 'track') return 'Laufbahn'
  if (leisure === 'sports_centre') return 'Sportanlage'
  if (leisure === 'swimming_area') return 'Badestelle'
  if (leisure === 'water_park' || leisure === 'swimming_pool') return 'Schwimmbad'
  if (leisure === 'golf_course') return 'Golfplatz'
  if (leisure === 'miniature_golf') return 'Minigolf'
  if (leisure === 'bowling_alley') return 'Bowlingbahn'
  if (leisure === 'ice_rink') return 'Eisbahn'
  if (leisure === 'dance') return 'Tanzschule'

  if (leisure === 'pitch') {
    const bySport: Record<string, string> = {
      soccer: 'Bolzplatz',
      football: 'Bolzplatz',
      basketball: 'Basketballplatz',
      volleyball: 'Volleyballfeld',
      beachvolleyball: 'Beachvolleyballfeld',
      tennis: 'Tennisplatz',
      table_tennis: 'Tischtennisplatte',
      badminton: 'Badmintonfeld',
      handball: 'Handballfeld',
      skateboard: 'Skateanlage',
      bmx: 'BMX-Bahn',
      boules: 'Boulebahn',
      petanque: 'Boulebahn',
      chess: 'Schachfeld',
      equestrian: 'Reitplatz',
      athletics: 'Sportplatz',
      multi: 'Mehrzweckfeld',
    }
    return (sport && bySport[sport]) || 'Bolzplatz'
  }

  return 'Sportplatz'
}

// ---------------------------------------------------------------------------
// Detailangaben aus OSM, lesbar gemacht (Untergrund, Licht, Oeffnungszeiten)
// ---------------------------------------------------------------------------

/** Welche OSM-Tags wir als Details uebernehmen. Alles andere wird verworfen. */
export const DETAIL_TAGS = [
  'surface',
  'lit',
  'covered',
  'indoor',
  'opening_hours',
  'wheelchair',
  'website',
  'operator',
  'phone',
  'description',
  'note',
  'start_date',
  'hoops',
  'goals',
  'fitness_station',
  'playground',
  'barrier',
  'max_age',
  'min_age',
  'fee',
  'charge',
] as const

export type PlaceDetails = Partial<Record<(typeof DETAIL_TAGS)[number], string>>

const SURFACE_DE: Record<string, string> = {
  grass: 'Rasen',
  artificial_turf: 'Kunstrasen',
  sand: 'Sand',
  asphalt: 'Asphalt',
  concrete: 'Beton',
  paved: 'befestigt',
  unpaved: 'unbefestigt',
  gravel: 'Kies',
  fine_gravel: 'feiner Kies',
  compacted: 'verdichtet',
  tartan: 'Tartan',
  clay: 'Sand (Tennis)',
  dirt: 'Erde',
  ground: 'Naturboden',
  wood: 'Holz',
  rubber: 'Gummi',
  paving_stones: 'Pflaster',
  woodchips: 'Holzschnitzel',
  earth: 'Erde',
  mud: 'Matsch',
  pebblestone: 'Kiesel',
}

const YESNO: Record<string, string> = { yes: 'ja', no: 'nein', limited: 'eingeschränkt' }

/**
 * Details als Liste "Bezeichnung: Wert" fuer die Ortsseite.
 * Nur, was sich fuer Menschen lohnt. Rohtags bleiben in der Datenbank.
 */
export function describeDetails(d: PlaceDetails): { label: string; value: string }[] {
  const out: { label: string; value: string }[] = []

  if (d.surface) out.push({ label: 'Untergrund', value: SURFACE_DE[d.surface] ?? d.surface })
  if (d.lit) out.push({ label: 'Beleuchtet', value: YESNO[d.lit] ?? d.lit })
  if (d.covered === 'yes') out.push({ label: 'Überdacht', value: 'ja' })
  if (d.indoor === 'yes') out.push({ label: 'Halle', value: 'ja' })
  if (d.opening_hours) out.push({ label: 'Öffnungszeiten', value: d.opening_hours })
  if (d.wheelchair) out.push({ label: 'Barrierefrei', value: YESNO[d.wheelchair] ?? d.wheelchair })
  if (d.hoops) out.push({ label: 'Körbe', value: d.hoops })
  if (d.goals) out.push({ label: 'Tore', value: d.goals })
  if (d.fitness_station) {
    out.push({ label: 'Geräte', value: d.fitness_station.split(';').join(', ') })
  }
  if (d.playground) out.push({ label: 'Spielgeräte', value: d.playground.split(';').join(', ') })
  if (d.min_age || d.max_age) {
    out.push({ label: 'Alter', value: `${d.min_age ?? '0'} bis ${d.max_age ?? '…'} Jahre` })
  }
  if (d.barrier === 'fence') out.push({ label: 'Eingezäunt', value: 'ja' })
  if (d.charge) out.push({ label: 'Preis', value: d.charge })
  if (d.start_date) out.push({ label: 'Gebaut', value: d.start_date })
  if (d.operator) out.push({ label: 'Betreiber', value: d.operator })
  if (d.phone) out.push({ label: 'Telefon', value: d.phone })

  return out
}

/** Freitext aus OSM (description und note), fuer die Ortsseite. */
export function detailNotes(d: PlaceDetails): string[] {
  return [d.description, d.note].filter((s): s is string => Boolean(s?.trim()))
}
