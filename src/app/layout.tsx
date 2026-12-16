import type { Metadata, Viewport } from 'next'
import { Barlow, Barlow_Condensed } from 'next/font/google'
import localFont from 'next/font/local'
import { GoogleAnalytics } from '@next/third-parties/google'
import { ANALYTICS_ON, GA_ID, IS_PRODUCTION, SITE_DESCRIPTION, SITE_NAME, SITE_TITLE, SITE_URL } from '@/lib/site'
import './globals.css'
import { InAppBrowser } from './InAppBrowser'

const display = Barlow_Condensed({
  subsets: ['latin'],
  weight: ['600', '700', '800'],
  style: ['normal', 'italic'],
  variable: '--font-display',
})

const body = Barlow({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-body',
})

// Self-hosted, because next/font/google for this family resolves through a Turbopack-internal module
// (@vercel/turbopack-next/internal/font/google/font) that a clean install does not always carry, and
// the whole build dies on it. The file is the telugu subset Noto Sans Telugu, variable 600-700, taken
// from fonts.gstatic.com and served from our own origin - no build-time fetch, no CDN dependency.
const telugu = localFont({
  src: [{ path: '../../public/fonts/noto-sans-telugu.woff2', weight: '600 700', style: 'normal' }],
  // named --font-kannada until 16 Dec 2026: a misnomer, the face is Telugu. Renamed so nobody hunts a Kannada font.
  variable: '--font-telugu',
  display: 'swap',
})

// The build that is actually running, baked into the page at build time. build-id.txt is a
// separate file and the CDN edge can serve the previous one, so it cannot be the authority:
// this meta tag ships inside the same HTML as the assets it describes.
const BUILD_ID = process.env.NEXT_PUBLIC_BUILD_ID ?? 'dev'

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: SITE_TITLE, template: `%s · ${SITE_NAME}` },
  description: SITE_DESCRIPTION,
  other: { build: BUILD_ID },
  applicationName: SITE_NAME,
  // added to the iPhone home screen, the city opens full screen without Safari's bars (Phase 6B)
  appleWebApp: { capable: true, title: 'Vizag', statusBarStyle: 'black-translucent' },
  // every ?invite= / ?connections / preview link is the same page
  alternates: { canonical: '/' },
  openGraph: {
    type: 'website',
    url: '/',
    siteName: SITE_NAME,
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    locale: 'en_IN',
  },
  twitter: { card: 'summary_large_image', title: SITE_TITLE, description: SITE_DESCRIPTION },
  // only production is indexed; dev, previews and *.vercel.app say noindex (next.config.ts sends the header too)
  robots: IS_PRODUCTION ? { index: true, follow: true } : { index: false, follow: false, nocache: true },
  formatDetection: { telephone: false, email: false, address: false },
}

const jsonLd = {
  '@context': 'https://schema.org',
  '@type': 'WebSite',
  name: SITE_NAME,
  url: SITE_URL,
  description: SITE_DESCRIPTION,
  inLanguage: 'en-IN',
}

export const viewport: Viewport = {
  themeColor: '#1C1F2B',
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: 'cover',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN" className={`${display.variable} ${body.variable} ${telugu.variable}`}>
      <body>
        {IS_PRODUCTION && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />}
        <InAppBrowser />
        {children}
        {/* The picture and the claim have to be the same object: a frame sent to someone carries the
            bundle hash it was actually built from, not the hash a message says it was. */}
        <div className="build-stamp" aria-hidden="true">BUILD {BUILD_ID}</div>
        <details className="osm-credit">
          <summary aria-label="Map and asset credits">© OpenStreetMap · Credits</summary>
          <div className="osm-credit-panel">
            <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">Map data © OpenStreetMap contributors</a>
            <a href="https://docs.overturemaps.org/attribution/" target="_blank" rel="noreferrer">Far-shore buildings: Overture Maps Foundation, ODbL 1.0 (OSM-derived)</a>
            <span>Textures: Poly Haven (CC0)</span>
            <span>Landmark text: Wikipedia (CC BY-SA, summaries may change)</span>
            <span>Weather: Open-Meteo (CC BY 4.0)</span>
            <span>Building heights estimated where not mapped; every far-shore height is inferred from footprint size, not surveyed</span>
            <span>INS Kursura reference photographs: IM3847 (CC BY-SA 4.0) and Pulkit Sinha (CC BY-SA 2.0), Wikimedia Commons</span>
            <span>
              Jagadamba Junction signage from a 28 January 2024 photograph,{' '}
              <a href="https://commons.wikimedia.org/wiki/File:Jagadamba_Junction_Bus_Stop,_Vizag.jpg" target="_blank" rel="noreferrer">
                Jagadamba Junction Bus Stop, Vizag
              </a>{' '}
              (CC BY 4.0), Wikimedia Commons, photographer credited on the file page
            </span>
          </div>
        </details>
      </body>
      {ANALYTICS_ON && <GoogleAnalytics gaId={GA_ID} />}
    </html>
  )
}
