import type { Metadata } from 'next'
import { Inter } from 'next/font/google'
import { cookies, headers } from 'next/headers'
import './globals.css'
import AppSidebar from '@/components/layout/AppSidebar'
import TopBar from '@/components/layout/TopBar'
import Footer from '@/components/layout/Footer'
import Providers from './providers'
import SessionMonitor from '@/components/auth/SessionMonitor'
import CookieNotice from '@/components/common/CookieNotice'
import BetaPhaseLoginNotice from '@/components/common/BetaPhaseLoginNotice'
import { ReadOnlyBanner } from '@/components/common/ReadOnlyProvider'
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar'
import { SIDEBAR_COOKIE, parseSidebarChoice } from '@/lib/sidebarState'
import { SCHEME_COOKIE, parseScheme, schemeAttribute } from '@/lib/colourScheme'
import { getBetaBannerText, getBetaLoginMessage, isBetaPhaseEnabled } from '@/lib/beta'
import { ThemeProvider } from 'next-themes'

const inter = Inter({ subsets: ['latin'] })

// The icons (app/favicon.ico, icon.png, apple-icon.png) and the link preview
// (app/opengraph-image.png, twitter-image.png) are files of the app folder:
// Next adds their tags. A preview image needs an absolute address, so the
// canonical origin of the site (NEXTAUTH_URL) is the base; read per request
// (this layout is dynamic).
const PREVIEW_TITLE = 'CSC - Catalog of Second Chances'
const PREVIEW_DESCRIPTION = 'A digital database for reclaimed architectural components.'

export function generateMetadata(): Metadata {
  let metadataBase: URL | undefined
  try {
    metadataBase = new URL(process.env.NEXTAUTH_URL || 'https://2ndchances.build')
  } catch {
    metadataBase = undefined
  }
  return {
    metadataBase,
    title: PREVIEW_TITLE,
    description: PREVIEW_DESCRIPTION,
    openGraph: {
      type: 'website',
      siteName: 'Catalog of Second Chances',
      title: PREVIEW_TITLE,
      description: PREVIEW_DESCRIPTION,
    },
    twitter: {
      card: 'summary_large_image',
      title: PREVIEW_TITLE,
      description: PREVIEW_DESCRIPTION,
    },
  }
}

// Beta/gh-interface flags come from the server's .env at request time. Without
// this, prerendering bakes in whatever the CI build machine saw (i.e. nothing).
export const dynamic = 'force-dynamic'

export default async function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const betaPhaseEnabled = isBetaPhaseEnabled()
  // the sidebar choice is read on the server, so the first paint has the
  // right width (decision 8.29)
  const sidebarChoice = parseSidebarChoice((await cookies()).get(SIDEBAR_COOKIE)?.value)
  // the colour scheme of this device, on <html> from the first paint (decision 8.209)
  const scheme = parseScheme((await cookies()).get(SCHEME_COOKIE)?.value)
  // the nonce of this request's Content-Security-Policy (proxy.ts, 8.164): the
  // inline script of next-themes carries it
  const nonce = (await headers()).get('x-nonce') ?? undefined

  return (
    <html lang="en" data-scheme={schemeAttribute(scheme)} suppressHydrationWarning>
      <body className={`${inter.className} min-h-screen`}>
        <ThemeProvider
          nonce={nonce}
          attribute="class"         // adds "light"/"dark" on <html>
          defaultTheme="system"     // server renders neutral; client sets "system"
          enableSystem={true}       // enable system theme detection
          disableTransitionOnChange // no flicker on toggle
          storageKey="csc-theme"   // use a new key so old `theme=dark` is ignored
          themes={['light','dark','system']} // explicit themes including system
        >
          <Providers>
            <SessionMonitor />
            {betaPhaseEnabled && <BetaPhaseLoginNotice message={getBetaLoginMessage()} />}
            <CookieNotice />
            <SidebarProvider initialChoice={sidebarChoice}>
              <AppSidebar
                betaBannerText={betaPhaseEnabled ? getBetaBannerText() : undefined}
              />
              <SidebarInset>
                <ReadOnlyBanner />
                <TopBar betaBannerText={betaPhaseEnabled ? getBetaBannerText() : undefined} />
                <main className="w-full max-w-full flex-1 overflow-x-hidden">{children}</main>
                <footer className="w-full">
                  <Footer />
                </footer>
              </SidebarInset>
            </SidebarProvider>
          </Providers>
        </ThemeProvider>
      </body>
    </html>
  )
}
