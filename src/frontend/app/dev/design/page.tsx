// app/dev/design/page.tsx --- review page of the design prototype (development only)
import { notFound } from 'next/navigation'

import ReviewPage, { type ReviewStart } from '@/components/prototype/design/ReviewPage'

export const dynamic = 'force-dynamic'

export default async function DesignReviewRoute({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  if (process.env.NODE_ENV !== 'development') notFound()
  const query = await searchParams
  const one = (key: string) => (typeof query[key] === 'string' ? (query[key] as string) : undefined)
  const start: ReviewStart = {
    id: one('id'), design: one('design'), view: one('view'), theme: one('theme'), size: one('size'), arrange: one('arrange'),
    demo: one('demo'),
  }
  return <ReviewPage start={start} />
}
