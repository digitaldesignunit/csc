'use client'

import { Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Loader2 } from 'lucide-react'
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid,
  LineChart, Line,
} from 'recharts'

import CatalogFilterBar from '@/components/catalog/CatalogFilterBar'
import {
  EMPTY_STATS,
  circulationItems,
  functionItems,
  materialItems,
  statsQuery,
  summaryLine,
  topN,
  type StatsResponse,
} from '@/lib/analytics'
import { useMaterials } from '@/lib/lineage'

/** Every bar and line: one colour of the colour scheme (8.215 c). */
const CHART_COLOR = 'var(--chart-1)'
// recharts draws a white tooltip and grey ticks by itself: take the mode's colours
const TOOLTIP_STYLE = {
  contentStyle: { backgroundColor: 'var(--card)', borderColor: 'var(--border)' },
  labelStyle: { color: 'var(--card-foreground)' },
  itemStyle: { color: 'var(--card-foreground)' },
}
const AXIS_TICK = { fill: 'var(--muted-foreground)' }

function MeasuredChartFrame({
  className,
  children,
}: {
  className?: string
  children: (size: { width: number; height: number }) => React.ReactNode
}) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })

  useEffect(() => {
    const element = containerRef.current
    if (!element) return

    const observer = new ResizeObserver((entries) => {
      const entry = entries[0]
      const nextWidth = Math.floor(entry.contentRect.width)
      const nextHeight = Math.floor(entry.contentRect.height)
      setSize((prev) => (
        prev.width === nextWidth && prev.height === nextHeight
          ? prev
          : { width: nextWidth, height: nextHeight }
      ))
    })

    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  return (
    <div ref={containerRef} className={className}>
      {size.width > 0 && size.height > 0 ? children(size) : null}
    </div>
  )
}

type Items = { label: string; count: number }[]

function BarCard({ title, description, items, angled = false, tall = false }: {
  title: string
  description?: string
  items: Items
  angled?: boolean
  tall?: boolean
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{title}</CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
      </CardHeader>
      <CardContent className={tall ? 'h-80 min-w-0' : 'h-64 min-w-0'}>
        {items.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nothing to show.</p>
        ) : (
          <MeasuredChartFrame className="h-full w-full min-w-0">
            {({ width, height }) => (
              <BarChart width={width} height={height} data={items}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="label" tick={AXIS_TICK} interval={0} {...(angled ? { angle: -25, textAnchor: 'end' as const, height: 60 } : {})} />
                <YAxis tick={AXIS_TICK} />
                <Tooltip {...TOOLTIP_STYLE} cursor={{ fill: 'var(--muted)' }} />
                <Bar dataKey="count" fill={CHART_COLOR} />
              </BarChart>
            )}
          </MeasuredChartFrame>
        )}
      </CardContent>
    </Card>
  )
}

/**
 * Horizontal bars with the number at the end of each bar (8.215 d). The rows
 * are HTML, so a long name wraps in its column and nothing is cut; the card
 * grows with the number of rows.
 */
function RowBarCard({ title, description, items }: {
  title: string
  description?: string
  items: Items
}) {
  const most = Math.max(1, ...items.map((item) => item.count))
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{title}</CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
      </CardHeader>
      <CardContent className="min-w-0">
        {items.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nothing to show.</p>
        ) : (
          <ul className="grid grid-cols-[fit-content(45%)_minmax(0,1fr)] items-center gap-x-2 gap-y-2 text-xs">
            {items.map((item) => (
              <li key={item.label} className="contents">
                <span className="text-right leading-tight wrap-anywhere">{item.label}</span>
                <span className="flex min-w-0 items-center gap-1.5">
                  {/* the room of the number stays free beside the longest bar */}
                  <span
                    className="h-5 min-w-0.5 shrink-0 rounded-sm"
                    style={{ width: `calc((100% - 4rem) * ${item.count / most})`, backgroundColor: CHART_COLOR }}
                    aria-hidden
                  />
                  <span className="text-muted-foreground tabular-nums">{item.count.toLocaleString('en-US')}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}

/**
 * Analytics (plan P11 stage 2, decision 8.118 C-3): the filter bar of Browse,
 * applied on change and kept in the URL; one line instead of the tiles; the
 * Overview opens with the function and material charts and the Circulation
 * chart; the descriptor keys are in the Descriptors tab. An anonymous visitor
 * sees the public tier.
 */
function Analytics() {
  const search = useSearchParams()
  const query = statsQuery(search)
  const [data, setData] = useState<StatsResponse | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [activeTab, setActiveTab] = useState('overview')
  const materials = useMaterials(true)

  useEffect(() => {
    let cancelled = false
    const controller = new AbortController()
    setLoading(true)
    ;(async () => {
      try {
        const res = await fetch(`/api/backend/identities/stats?${query}`, {
          cache: 'no-store',
          credentials: 'include',
          signal: controller.signal,
        })
        if (cancelled) return
        if (res.status === 404) {
          setData(EMPTY_STATS)
          setError(null)
        } else if (!res.ok) {
          throw new Error(`Failed to load stats (${res.status})`)
        } else {
          setData((await res.json()) as StatsResponse)
          setError(null)
        }
      } catch (e: unknown) {
        if (cancelled || (e as Error).name === 'AbortError') return
        setError((e as Error).message)
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
      controller.abort()
    }
  }, [query])

  const materialLabel = useMemo(() => {
    const byId = new Map(materials.map((m) => [m._id, m.label]))
    return (id: string) => byId.get(id) ?? id
  }, [materials])

  const functions = useMemo(() => functionItems(data?.byOriginalFunction), [data])
  // the Overview card: the eight most frequent, the rest as others (8.215 d)
  const functionsTop = useMemo(() => topN(functions, 8), [functions])
  const materialRows = useMemo(
    () => materialItems(topN(data?.byMaterial), materialLabel),
    [data, materialLabel],
  )
  const datasetRows = useMemo(() => topN(data?.byDataset), [data])
  const circulation = useMemo(() => circulationItems(data?.byCirculation), [data])

  return (
    <div className="mx-auto w-full max-w-[1400px] space-y-3 p-3 sm:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-xl font-bold sm:text-2xl">Analytics</h1>
        <p className="flex items-center gap-1.5 text-sm text-muted-foreground" aria-live="polite">
          {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />}
          {data ? summaryLine(data) : ''}
        </p>
      </div>

      <CatalogFilterBar circulation="all" withSize={false} />

      {error && (
        <Card>
          <CardContent className="pt-6 text-sm text-destructive" role="alert">{error}</CardContent>
        </Card>
      )}

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="max-w-full justify-start gap-1.5 overflow-x-auto scroll-x-cue [--scroll-cover:var(--muted)] [--scroll-bg:var(--muted)]">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="types">Functions</TabsTrigger>
          <TabsTrigger value="materials">Materials</TabsTrigger>
          <TabsTrigger value="datasets">Datasets</TabsTrigger>
          <TabsTrigger value="descriptors">Descriptors</TabsTrigger>
          <TabsTrigger value="timeline">Timeline</TabsTrigger>
        </TabsList>

        {data && activeTab === 'overview' && (
          <TabsContent value="overview" className="mt-3">
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              <RowBarCard title="Original function" items={functionsTop} />
              <BarCard title="Material" description="The ten most frequent, the rest as others" items={materialRows} angled />
              <BarCard title="Circulation" description="Where the components are: in place, not in place, out of circulation" items={circulation} />
              <BarCard
                title="Complexity"
                items={(data?.byComplexity ?? []).map((d) => ({ ...d, label: String(d.label) }))}
              />
            </div>
          </TabsContent>
        )}

        {data && activeTab === 'types' && (
          <TabsContent value="types" className="mt-3">
            <RowBarCard title="By original function" description="What the components were in their previous life" items={functions} />
          </TabsContent>
        )}

        {data && activeTab === 'materials' && (
          <TabsContent value="materials" className="mt-3">
            <BarCard title="Top materials" description="Top 10 plus others" items={materialRows} angled tall />
          </TabsContent>
        )}

        {data && activeTab === 'datasets' && (
          <TabsContent value="datasets" className="mt-3">
            <BarCard title="Top datasets" description="Top 10 plus others" items={datasetRows} angled tall />
          </TabsContent>
        )}

        {data && activeTab === 'descriptors' && (
          <TabsContent value="descriptors" className="mt-3">
            <BarCard
              title="Descriptor keys"
              description="How many components carry each descriptor"
              items={topN(data?.descriptorsKeys, 12)}
              angled
              tall
            />
          </TabsContent>
        )}

        {data && activeTab === 'timeline' && (
          <TabsContent value="timeline" className="mt-3">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">New per month</CardTitle>
                <CardDescription>Created date trend</CardDescription>
              </CardHeader>
              <CardContent className="h-80 min-w-0">
                <MeasuredChartFrame className="h-full w-full min-w-0">
                  {({ width, height }) => (
                    <LineChart width={width} height={height} data={data?.createdMonthly ?? []}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="label" tick={AXIS_TICK} />
                      <YAxis tick={AXIS_TICK} />
                      <Tooltip {...TOOLTIP_STYLE} />
                      <Line type="monotone" dataKey="count" stroke={CHART_COLOR} strokeWidth={2} dot={false} />
                    </LineChart>
                  )}
                </MeasuredChartFrame>
              </CardContent>
            </Card>
          </TabsContent>
        )}
      </Tabs>
    </div>
  )
}

export default function AnalyticsPage() {
  return (
    <Suspense fallback={null}>
      <Analytics />
    </Suspense>
  )
}
