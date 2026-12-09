'use client'

import { useEffect } from 'react'
import { usePathname } from 'next/navigation'

import { componentIdOfPath } from '@/lib/recentList'
import { forgetRecentComponent, useRecentUserId } from '@/lib/recentComponents'

/**
 * Takes a component out of the signed-in user's Recent list (8.29, 8.203):
 * give it the id, or none to read the id from the address (the 404 page). It
 * renders nothing.
 */
export default function ForgetRecentComponent({ id }: { id?: string }) {
  const userId = useRecentUserId()
  const pathname = usePathname()
  const target = id ?? componentIdOfPath(pathname)
  useEffect(() => {
    if (userId && target) forgetRecentComponent(userId, target)
  }, [userId, target])
  return null
}
