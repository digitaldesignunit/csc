import React from 'react'
import DiceLoader from '@/components/brand/DiceLoader'

interface LoadingSpinnerProps {
  /** Width of the loader in px. */
  size?: number
}

/**
 * The loading mark of the 3D viewer: the CSC dice loader (release 0.6.4.8,
 * item f), shown in the middle of the scene while a mesh or a point cloud loads.
 */
export function LoadingSpinner({ size = 64 }: LoadingSpinnerProps) {
  return <DiceLoader size={size} label="Loading geometry" />
}
