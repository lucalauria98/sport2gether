import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  // PGlite und der pg-Treiber duerfen nicht in das Client-Bundle wandern.
  serverExternalPackages: ['@electric-sql/pglite', 'pg'],
}

export default nextConfig
