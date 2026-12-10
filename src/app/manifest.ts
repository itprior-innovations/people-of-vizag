export const dynamic = 'force-static'
import type { MetadataRoute } from 'next'
import { SITE_DESCRIPTION, SITE_NAME } from '@/lib/site'

export default function manifest(): MetadataRoute.Manifest {
  const base = process.env.NEXT_PUBLIC_BASE_PATH || ''
  return {
    name: SITE_NAME,
    short_name: 'Vizag',
    description: SITE_DESCRIPTION,
    start_url: `${base}/`,
    scope: `${base}/`,
    display: 'fullscreen',
    background_color: '#1C1F2B',
    theme_color: '#1C1F2B',
    icons: [{ src: `${base}/icon.svg`, sizes: 'any', type: 'image/svg+xml' }],
  }
}
