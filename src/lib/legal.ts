import { readFileSync } from 'node:fs'
import path from 'node:path'

/**
 * Rechtstexte aus src/content/recht/<name>.txt (siehe LIESMICH.txt dort).
 * Format: "# " Ueberschrift, Leerzeile trennt Absaetze, "- " Aufzaehlung,
 * erste Zeile "PLATZHALTER" zeigt den Hinweis oben.
 */
export type LegalBlock =
  | { kind: 'h'; text: string }
  | { kind: 'p'; text: string }
  | { kind: 'ul'; items: string[] }

export type LegalDoc = { placeholder: boolean; blocks: LegalBlock[] }

export function parseLegal(raw: string): LegalDoc {
  const lines = raw.replace(/\r\n/g, '\n').split('\n')
  let placeholder = false
  if (lines[0]?.trim() === 'PLATZHALTER') {
    placeholder = true
    lines.shift()
  }
  const blocks: LegalBlock[] = []
  let para: string[] = []
  const flush = () => {
    if (para.length === 0) return
    if (para.every((l) => l.startsWith('- '))) {
      blocks.push({ kind: 'ul', items: para.map((l) => l.slice(2)) })
    } else {
      blocks.push({ kind: 'p', text: para.join(' ') })
    }
    para = []
  }
  for (const line of lines) {
    const l = line.trim()
    if (!l) flush()
    else if (l.startsWith('# ')) {
      flush()
      blocks.push({ kind: 'h', text: l.slice(2) })
    } else para.push(l)
  }
  flush()
  return { placeholder, blocks }
}

export function loadLegal(name: 'impressum' | 'datenschutz' | 'nutzungsbedingungen'): LegalDoc {
  const file = path.join(process.cwd(), 'src/content/recht', `${name}.txt`)
  return parseLegal(readFileSync(file, 'utf8'))
}
