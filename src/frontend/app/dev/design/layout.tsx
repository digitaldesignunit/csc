// app/dev/design/layout.tsx --- the design prototype (development only)
import { notFound } from 'next/navigation'

export default function DesignPrototypeLayout({ children }: { children: React.ReactNode }) {
  // a production build answers 404 for everything under /dev/design
  if (process.env.NODE_ENV !== 'development') notFound()
  return <>{children}</>
}
