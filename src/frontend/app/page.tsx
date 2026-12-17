'use client'

import Link from 'next/link'
import { useSession } from 'next-auth/react'
import { Braces, Globe, Plug } from 'lucide-react'

import BackgroundMesh from '@/components/components/BackgroundMesh'
import GrasshopperIcon from '@/components/brand/GrasshopperIcon'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import HomeLogo, { StillDiceNoscript } from '@/components/brand/HomeLogo'
import HomeTagline from '@/components/brand/HomeTagline'
import { useRegistration } from '@/hooks/useRegistration'
import { signInButtonText } from '@/lib/registration'

/**
 * The home page (plan P11 stage 3, decision 8.118 C-1): the one page a
 * visitor can read, so the call to action comes first: browse. Then how the
 * catalog is used, then two sentences about it.
 */
export default function Home() {
  const { data: session, status } = useSession()
  const known = status !== 'loading'
  const { info: registration } = useRegistration(status === 'unauthenticated')
  const signedIn = known && Boolean(session?.user) && !(session as { error?: string } | null)?.error

  return (
    <div className="relative min-h-[80vh] md:min-h-[90vh]">
      <BackgroundMesh
        className="absolute inset-0 -z-10"
        opacity={0.08}
        rotationSpeed={0.15}
        intensity={0.2}
        scale={1.0}
      />

      <div className="relative z-10 mx-auto w-full max-w-3xl space-y-5 p-4 sm:p-6">
        <section className="space-y-4 pt-4 sm:pt-10">
          <div className="space-y-2">
            <h1>
              <HomeLogo />
            </h1>
            <HomeTagline />
            <StillDiceNoscript />
          </div>
          <div className="flex flex-wrap gap-3">
            {signedIn ? (
              <>
                <Button asChild size="lg"><Link href="/components">Browse</Link></Button>
                <Button asChild size="lg" variant="outline"><Link href="/scan">Scan a tag</Link></Button>
              </>
            ) : (
              <>
                <Button asChild size="lg"><Link href="/components">Browse the catalog</Link></Button>
                {known && (
                  <Button asChild size="lg" variant="outline"><Link href="/auth/signin">{signInButtonText(registration)}</Link></Button>
                )}
              </>
            )}
          </div>
        </section>

        <Card className="bg-card/75">
          <CardHeader className="pb-2"><CardTitle className="text-base">How it is used</CardTitle></CardHeader>
          <CardContent className="grid gap-4 text-sm leading-relaxed sm:grid-cols-2">
            <div className="space-y-1">
              <p className="flex items-center gap-2 font-medium"><Globe className="h-4 w-4 text-muted-foreground" aria-hidden />On the web</p>
              <p>Browse and filter components, open a component with its geometry and records, and on site record
                components and evidence from a phone.</p>
            </div>
            <div className="space-y-1">
              <p className="flex items-center gap-2 font-medium"><GrasshopperIcon className="h-4 w-4 text-muted-foreground" aria-hidden />In Grasshopper</p>
              <p>Components for Rhino read and write the same catalog for design and documentation.
                See <Link href="/gh-interface" className="text-link underline underline-offset-4">Grasshopper</Link>.</p>
            </div>
            <div className="space-y-1">
              <p className="flex items-center gap-2 font-medium"><Braces className="h-4 w-4 text-muted-foreground" aria-hidden />Over the REST API</p>
              <p>Scripts and other software read and write the same catalog over HTTP.
                See <a href="https://api.2ndchances.build/docs#/" target="_blank" rel="noopener noreferrer"
                  className="text-link underline underline-offset-4">API docs</a>.</p>
            </div>
            <div className="space-y-1 opacity-60">
              <p className="flex items-center gap-2 font-medium">
                <Plug className="h-4 w-4 text-muted-foreground" aria-hidden />With Claude
                <span className="rounded-full border px-2 py-0.5 text-xs font-normal">Early access</span>
              </p>
              <p>An MCP server lets Claude read the catalog after you sign in and allow it. For now only some
                accounts can connect.</p>
            </div>
          </CardContent>
        </Card>

        <Card className="bg-card/75">
          <CardHeader className="pb-2"><CardTitle className="text-base">About</CardTitle></CardHeader>
          <CardContent className="text-sm leading-relaxed">
            <p>
              The <i>Catalog of Second Chances</i> is a research and teaching repository of digitised building
              components that promotes reuse and circularity in architecture. It is developed as a case study
              of a doctoral thesis; <Link href="/credits" className="text-link underline underline-offset-4">Credits</Link> has
              the details.
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
