'use client'

/**
 * The review page of the design prototype (development only): the component
 * page (Current) and design C, its dev-only reference route with demo states,
 * in same-origin frames at a large display, a tablet and a phone, light or dark,
 * so that the three sizes can be judged at once. Since design C went onto the
 * component page, Current and C draw the same components; C adds the demo
 * snapshot states and a demo title.
 * Goes with the dev route when the style branch is merged.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { ExternalLink } from 'lucide-react'

import { cn } from '@/lib/utils'

type Variant = 'current' | 'c'
type Mode = 'devices' | 'compare'
type Theme = 'light' | 'dark'
type Zoom = 'fit' | '1' | '0.5'
type Device = { key: 'large' | 'medium' | 'phone'; label: string; w: number; h: number }

const RICH_ID = '7ebdd53b-27e4-4098-a3e5-f000790fd7c5'
const GAP = 16

const DEVICES: Device[] = [
  { key: 'large', label: 'Large', w: 1536, h: 960 },
  { key: 'medium', label: 'Medium', w: 834, h: 1112 },
  { key: 'phone', label: 'Phone', w: 390, h: 844 },
]

const VARIANT_LABEL: Record<Variant, string> = { current: 'Component page', c: 'Design C (dev route)' }

function frameSrc(variant: Variant, id: string, demo: boolean): string {
  const safe = encodeURIComponent(id.trim())
  if (variant === 'c') {
    return `/dev/design/c/${safe}${demo ? '?demo=states' : ''}`
  }
  return `/components/${safe}`
}

/** Hides the cookie notice inside a frame only (nothing is stored; the notice stays as it is elsewhere). */
function hideCookieNotice(doc: Document) {
  if (doc.getElementById('ds-review-style')) return
  const style = doc.createElement('style')
  style.id = 'ds-review-style'
  style.textContent = '[role="region"][aria-label="Cookies"] { display: none !important; }'
  doc.head.appendChild(style)
}

/** Puts the theme on a framed document (next-themes may set its own, so the caller watches the class too). */
function applyTheme(root: HTMLElement, theme: Theme) {
  const dark = theme === 'dark'
  if (root.classList.contains('dark') !== dark) root.classList.toggle('dark', dark)
  if (root.classList.contains('light') === dark) root.classList.toggle('light', !dark)
  root.style.colorScheme = theme
}

function Frame({ src, w, h, scale, theme, title }: {
  src: string
  w: number
  h: number
  scale: number
  theme: Theme
  title: string
}) {
  const [element, setElement] = useState<HTMLIFrameElement | null>(null)
  const [loadedAt, setLoadedAt] = useState(0)
  useEffect(() => {
    const root = element?.contentDocument?.documentElement
    if (!root) return
    applyTheme(root, theme)
    hideCookieNotice(element.contentDocument)
    const observer = new MutationObserver(() => applyTheme(root, theme))
    observer.observe(root, { attributes: true, attributeFilter: ['class'] })
    return () => observer.disconnect()
  }, [element, theme, loadedAt])
  return (
    <div className="overflow-hidden rounded-md border border-border bg-background shadow-sm"
      style={{ width: w * scale, height: h * scale }}>
      <iframe ref={setElement} src={src} title={title} width={w} height={h}
        onLoad={() => setLoadedAt(Date.now())}
        style={{ width: w, height: h, transform: `scale(${scale})`, transformOrigin: 'top left', border: 0 }} />
    </div>
  )
}

function Caption({ label, w, h, scale, src }: { label: string; w: number; h: number; scale: number; src: string }) {
  return (
    <div className="mt-1.5 flex items-center justify-between gap-2 text-xs text-muted-foreground">
      <span>{label}: {w} x {h} px, shown at {Math.round(scale * 100)} %</span>
      <a href={src} target="_blank" rel="noopener noreferrer"
        className="inline-flex items-center gap-1 text-foreground underline underline-offset-2">
        Open in new tab <ExternalLink className="h-3 w-3" aria-hidden />
      </a>
    </div>
  )
}

function NumberField({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <label className="flex items-center gap-1 text-xs">
      <span className="text-muted-foreground">{label}</span>
      <input type="number" min={200} max={4000} value={value}
        onChange={(event) => {
          const next = Number(event.target.value)
          if (Number.isFinite(next) && next > 0) onChange(next)
        }}
        className="h-7 w-16 rounded border border-input bg-background px-1.5 text-right text-xs tabular-nums" />
    </label>
  )
}

function Choice<T extends string>({ name, value, options, onChange }: {
  name: string
  value: T
  options: { value: T; label: string }[]
  onChange: (v: T) => void
}) {
  return (
    <div role="radiogroup" aria-label={name} className="inline-flex overflow-hidden rounded-md border border-input">
      {options.map((option) => (
        <button key={option.value} type="button" role="radio" aria-checked={value === option.value}
          onClick={() => onChange(option.value)}
          className={cn('h-8 border-l border-input px-3 text-xs first:border-l-0',
            value === option.value ? 'bg-foreground font-semibold text-background' : 'bg-background hover:bg-muted')}>
          {option.label}
        </button>
      ))}
    </div>
  )
}

/** Start values, from the address (`?id=&design=&view=&theme=&size=`), so that a view can be linked. */
export type ReviewStart = {
  id?: string
  design?: string
  view?: string
  theme?: string
  size?: string
  arrange?: string
  demo?: string
}

const pick = <T extends string>(value: string | undefined, allowed: readonly T[], fallback: T): T =>
  (allowed as readonly string[]).includes(value ?? '') ? (value as T) : fallback

export default function ReviewPage({ start = {} }: { start?: ReviewStart }) {
  const first = start.id?.trim() || RICH_ID
  const [idInput, setIdInput] = useState(first)
  const [id, setId] = useState(first)
  const [variant, setVariant] = useState<Variant>(pick(start.design, ['current', 'c'] as const, 'c'))
  const [demo, setDemo] = useState<boolean>(start.demo === 'states')
  const [mode, setMode] = useState<Mode>(pick(start.view, ['devices', 'compare'] as const, 'devices'))
  const [theme, setTheme] = useState<Theme>(pick(start.theme, ['light', 'dark'] as const, 'light'))
  const [zoom, setZoom] = useState<Zoom>('fit')
  const [compareKey, setCompareKey] = useState<Device['key']>(pick(start.size, ['large', 'medium', 'phone'] as const, 'large'))
  const [stack, setStack] = useState<'stacked' | 'row'>(pick(start.arrange, ['stacked', 'row'] as const, 'stacked'))
  const [sizes, setSizes] = useState<Record<Device['key'], { w: number; h: number }>>({
    large: { w: 1536, h: 960 }, medium: { w: 834, h: 1112 }, phone: { w: 390, h: 844 },
  })
  const hostRef = useRef<HTMLDivElement | null>(null)
  const [hostWidth, setHostWidth] = useState(1200)

  useEffect(() => {
    const node = hostRef.current
    if (!node) return
    const observer = new ResizeObserver(([entry]) => setHostWidth(entry.contentRect.width))
    observer.observe(node)
    setHostWidth(node.clientWidth)
    return () => observer.disconnect()
  }, [])

  const shown: { key: string; label: string; variant: Variant; w: number; h: number }[] = useMemo(() => {
    if (mode === 'devices') {
      return DEVICES.map((d) => ({ key: d.key, label: `${VARIANT_LABEL[variant]}, ${d.label.toLowerCase()}`, variant, ...sizes[d.key] }))
    }
    const size = sizes[compareKey]
    const set: Variant[] = ['current', 'c']
    return set.map((v) => ({ key: v, label: `${VARIANT_LABEL[v]}, ${compareKey}`, variant: v, ...size }))
  }, [mode, variant, sizes, compareKey])

  // one scale for every frame of a row, so that the sizes stay comparable
  const rowed = mode === 'devices' || stack === 'row'
  const sumW = shown.reduce((sum, f) => sum + f.w, 0)
  const maxW = Math.max(...shown.map((f) => f.w))
  const fit = rowed ? (hostWidth - GAP * (shown.length - 1)) / sumW : hostWidth / maxW
  const scale = zoom === 'fit' ? Math.min(1, Math.max(0.1, fit)) : Number(zoom)

  const setSize = (key: Device['key'], patch: Partial<{ w: number; h: number }>) =>
    setSizes((prev) => ({ ...prev, [key]: { ...prev[key], ...patch } }))

  return (
    <div className="mx-auto w-full max-w-[120rem] space-y-3 p-3 sm:p-4">
      <header className="space-y-3 rounded-lg border border-border bg-card p-3">
        <div className="flex flex-wrap items-end gap-3">
          <form className="flex min-w-0 flex-1 basis-96 items-end gap-2"
            onSubmit={(event) => { event.preventDefault(); setId(idInput.trim()) }}>
            <label className="min-w-0 flex-1 text-xs">
              <span className="mb-1 block text-muted-foreground">Component id</span>
              <input value={idInput} onChange={(event) => setIdInput(event.target.value)}
                className="h-8 w-full rounded border border-input bg-background px-2 font-mono text-xs" />
            </label>
            <button type="submit" className="h-8 rounded-md bg-foreground px-3 text-xs font-medium text-background">Load</button>
          </form>
          <div className="space-y-1">
            <span className="block text-xs text-muted-foreground">View</span>
            <Choice name="Mode" value={mode} onChange={setMode}
              options={[{ value: 'devices', label: 'Three sizes' }, { value: 'compare', label: 'Compare both' }]} />
          </div>
          {mode === 'devices' ? (
            <div className="space-y-1">
              <span className="block text-xs text-muted-foreground">Design</span>
              <Choice name="Design" value={variant} onChange={setVariant}
                options={[{ value: 'current', label: 'Component page' }, { value: 'c', label: 'C (dev route)' }]} />
            </div>
          ) : (
            <>
              <div className="space-y-1">
                <span className="block text-xs text-muted-foreground">Size</span>
                <Choice name="Size" value={compareKey} onChange={setCompareKey}
                  options={DEVICES.map((d) => ({ value: d.key, label: d.label }))} />
              </div>
              <div className="space-y-1">
                <span className="block text-xs text-muted-foreground">Arrangement</span>
                <Choice name="Arrangement" value={stack} onChange={setStack}
                  options={[{ value: 'stacked', label: 'Stacked' }, { value: 'row', label: 'Side by side' }]} />
              </div>
            </>
          )}
          <div className="space-y-1">
            <span className="block text-xs text-muted-foreground">Snapshots in C</span>
            <Choice name="Snapshots in C" value={demo ? 'demo' : 'real'} onChange={(value) => setDemo(value === 'demo')}
              options={[{ value: 'real', label: 'As stored' }, { value: 'demo', label: 'Demo states' }]} />
          </div>
          <div className="space-y-1">
            <span className="block text-xs text-muted-foreground">Theme</span>
            <Choice name="Theme" value={theme} onChange={setTheme}
              options={[{ value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]} />
          </div>
          <div className="space-y-1">
            <span className="block text-xs text-muted-foreground">Scale</span>
            <Choice name="Scale" value={zoom} onChange={setZoom}
              options={[{ value: 'fit', label: 'Fit' }, { value: '0.5', label: '50 %' }, { value: '1', label: '100 %' }]} />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          {DEVICES.map((d) => (
            <fieldset key={d.key} className="flex items-center gap-2" disabled={mode === 'compare' && d.key !== compareKey}>
              <legend className="sr-only">{d.label} size</legend>
              <span className="w-14 text-xs font-medium">{d.label}</span>
              <NumberField label="W" value={sizes[d.key].w} onChange={(w) => setSize(d.key, { w })} />
              <NumberField label="H" value={sizes[d.key].h} onChange={(h) => setSize(d.key, { h })} />
            </fieldset>
          ))}
          <p className="text-xs text-muted-foreground">
            Rich: 697 (public), 709 (mesh and point cloud, sign in). Sparse: 701 (batch). Frames share your session.
          </p>
        </div>
      </header>

      <div ref={hostRef} className="w-full">
        <div className={cn('flex gap-4 overflow-x-auto pb-2', rowed ? 'flex-row items-start' : 'flex-col items-start')}>
          {shown.map((frame) => {
            const src = frameSrc(frame.variant, id, demo)
            return (
              <figure key={`${frame.key}-${id}`} className="m-0 shrink-0">
                <Frame src={src} w={frame.w} h={frame.h} scale={scale} theme={theme} title={frame.label} />
                <figcaption style={{ width: frame.w * scale }}>
                  <Caption label={frame.label} w={frame.w} h={frame.h} scale={scale} src={src} />
                </figcaption>
              </figure>
            )
          })}
        </div>
      </div>
    </div>
  )
}
