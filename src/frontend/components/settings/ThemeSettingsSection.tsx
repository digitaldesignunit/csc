'use client'

import { Palette } from 'lucide-react'
import { useTheme } from 'next-themes'
import { useEffect, useState } from 'react'

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { applyScheme, parseScheme, type ColourScheme } from '@/lib/colourScheme'

const OPTIONS = [
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
  { value: 'system', label: 'System' },
] as const

// the two colours of each scheme, fixed: a swatch shows its own scheme, not the one in use
const SCHEMES: { value: ColourScheme; label: string; swatch: [string, string] }[] = [
  { value: 'ddu', label: 'DDU', swatch: ['#EF509C', '#002CFF'] },
  { value: 'csc', label: 'CSC', swatch: ['#004E73', '#17A698'] },
]

/**
 * Settings, "Appearance": light, dark or system (decision 8.118 S6) and the colour scheme (8.209), which
 * is chosen here only.
 */
export default function ThemeSettingsSection() {
  const { theme, setTheme } = useTheme()
  const [mounted, setMounted] = useState(false)
  // the server has put the cookie's scheme on <html>; read it from there
  const [scheme, setScheme] = useState<ColourScheme | null>(null)
  useEffect(() => {
    setMounted(true)
    setScheme(parseScheme(document.documentElement.dataset.scheme))
  }, [])

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base">
          <Palette className="h-4 w-4 text-muted-foreground" aria-hidden />
          Appearance
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div role="radiogroup" aria-label="Appearance" className="flex flex-wrap gap-4 text-sm">
          {OPTIONS.map((option) => (
            <label key={option.value} className="flex cursor-pointer items-center gap-2">
              <input
                type="radio"
                name="appearance"
                value={option.value}
                className="h-4 w-4 accent-primary"
                checked={mounted && (theme ?? 'system') === option.value}
                onChange={() => setTheme(option.value)}
              />
              {option.label}
            </label>
          ))}
        </div>
        <p className="mt-4 mb-2 text-sm font-medium" aria-hidden>Colour scheme</p>
        <div role="radiogroup" aria-label="Colour scheme" className="flex flex-wrap gap-4 text-sm">
          {SCHEMES.map((option) => (
            <label key={option.value} className="flex cursor-pointer items-center gap-2">
              <input
                type="radio"
                name="colour-scheme"
                value={option.value}
                className="h-4 w-4 accent-primary"
                checked={scheme === option.value}
                onChange={() => {
                  applyScheme(option.value)
                  setScheme(option.value)
                }}
              />
              {option.label}
              <span aria-hidden className="flex overflow-hidden rounded-sm border border-border">
                {option.swatch.map((colour) => (
                  <span key={colour} className="block h-3.5 w-3.5" style={{ backgroundColor: colour }} />
                ))}
              </span>
            </label>
          ))}
        </div>
      </CardContent>
    </Card>
  )
}
