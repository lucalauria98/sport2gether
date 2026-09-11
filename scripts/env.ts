import { existsSync } from 'node:fs'

/**
 * Laedt .env fuer Skripte. Next.js macht das fuer die Anwendung selbst,
 * eigenstaendige Skripte muessen es selbst tun.
 */
export function loadEnv(): void {
  for (const file of ['.env.local', '.env']) {
    if (!existsSync(file)) continue
    try {
      process.loadEnvFile(file)
    } catch {
      // Datei unlesbar oder fehlerhaft. Dann gelten die Voreinstellungen.
    }
  }
}
