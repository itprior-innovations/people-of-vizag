import type { NextConfig } from 'next'

// STATIC_EXPORT=1 builds a GitHub Pages bundle (out/) under /people-of-vizag.
const STATIC = process.env.STATIC_EXPORT === '1'
const BASE = STATIC ? '/people-of-vizag' : ''

const nextConfig: NextConfig = {
  reactStrictMode: true,
  devIndicators: false,
  ...(STATIC ? { output: 'export' as const, basePath: BASE, images: { unoptimized: true } } : {}),
  // Only these two are sent to the browser. The publishable key is safe to ship (row-level
  // security guards the data). SUPABASE_SECRET_KEY is deliberately NOT listed — it must
  // never reach client code.
  env: {
    SUPABASE_URL: process.env.SUPABASE_URL,
    SUPABASE_PUBLISHABLE_KEY: process.env.SUPABASE_PUBLISHABLE_KEY,
    NEXT_PUBLIC_BASE_PATH: BASE,
  },
  ...(STATIC
    ? {}
    : {
        // Search engines only index production. Every other deployment — dev, previews,
        // local — answers noindex on every response; production keeps the API and /admin out too.
        async headers() {
          const noindex = [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }]
          if (process.env.VERCEL_ENV !== 'production') return [{ source: '/:path*', headers: noindex }]
          return [
            { source: '/api/:path*', headers: noindex },
            { source: '/admin', headers: noindex },
          ]
        },
      }),
}

export default nextConfig
