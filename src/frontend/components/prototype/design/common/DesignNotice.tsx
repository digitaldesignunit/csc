import Link from 'next/link'

/** Where the prototype does not draw a page: a line and a link to the production page. */
export default function DesignNotice({ reason, href }: { reason: string; href: string }) {
  return (
    <div className="mx-auto max-w-xl space-y-3 p-6">
      <p className="ds-t-lead">{reason}</p>
      <p className="ds-t-body">
        The design prototype shows the regular case only.{' '}
        <Link href={href} className="ds-link">Open the production page</Link>.
      </p>
    </div>
  )
}
