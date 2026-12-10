'use client'

import { Skeleton } from '@/components/ui/skeleton'
import { Card } from '@/components/ui/card'
import DiceLoader from '@/components/brand/DiceLoader'

export default function ComponentViewerSkeleton({
  message,
  loading = false,
} : {
  message: string
  /** Show the dice loader above the message (the geometry is on its way). */
  loading?: boolean
}) {

  return (
    <Card className='flex h-[40dvh] m-2'>
      <div className='flex flex-col space-y-3 grow'>
        <div className='relative m-2 flex h-full flex-col items-center justify-center gap-2'>
          {/* the pulse is the background only: the loader and the text above it stay steady */}
          <Skeleton className='absolute inset-0 rounded-xl' />
          {loading ? <DiceLoader size={72} className='relative' /> : null}
          <strong className='relative'>{message}</strong>
        </div>
      </div>
    </Card>
  )
}
