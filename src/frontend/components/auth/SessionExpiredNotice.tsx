'use client'

import { useSearchParams } from 'next/navigation'
import { AlertCircle } from 'lucide-react'

export default function SessionExpiredNotice() {
  const searchParams = useSearchParams()
  const error = searchParams.get('error')

  if (error !== 'SessionExpired') {
    return null
  }

  return (
    <div className="mb-4 p-3 bg-warn border border-warn-foreground/30 rounded-lg">
      <div className="flex items-center gap-2">
        <AlertCircle className="h-4 w-4 text-warn-foreground" />
        <p className="text-sm text-warn-foreground">
          Your session has expired for security reasons. Please sign in again to continue.
        </p>
      </div>
    </div>
  )
}
