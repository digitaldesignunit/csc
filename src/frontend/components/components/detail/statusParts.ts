import type { CatalogComponent } from '@/generated/CatalogModels'
import { primarySnapshot } from '@/generated/catalogExtras'
import { circulationChip, statusChip, type ChipTone } from '@/lib/componentDetail'
import { conditionBadge } from '@/lib/evidence/format'
import { conditionLabel, isReserved } from '../componentDetailShared'

export type StatusPart = { key: string; label: string; value: string; tone: ChipTone; href?: string; title?: string }

/** Publishing status, circulation and condition (and a reservation), as plain label and value pairs. */
export function statusParts(catalog: CatalogComponent): StatusPart[] {
  const { identity } = catalog
  const snapshot = primarySnapshot(catalog)
  const parts: StatusPart[] = []
  if (identity.withdrawn) {
    parts.push({
      key: 'status', label: 'Status', tone: 'bad', href: '/reference',
      value: identity.withdrawn.duplicate_of ? 'Withdrawn as duplicate' : 'Withdrawn',
    })
  } else {
    const status = statusChip(snapshot)
    parts.push({ key: 'status', label: 'Status', value: status.label, tone: status.tone, href: '/reference', title: status.title })
    const circulation = circulationChip(identity)
    parts.push({ key: 'circulation', label: 'Circulation', value: circulation.label, tone: circulation.tone, href: '/reference', title: circulation.title })
  }
  if (isReserved(identity)) {
    parts.push({ key: 'reserved', label: 'Reservation', value: 'Reserved for a project', tone: 'neutral' })
  }
  const grade = conditionBadge(snapshot.properties).grade
  parts.push({
    key: 'condition', label: 'Condition', tone: grade === null ? 'neutral' : grade >= 3 ? 'good' : grade === 2 ? 'warn' : 'bad',
    value: grade === null ? 'Not assessed' : (conditionLabel(grade).split('---')[1] ?? conditionLabel(grade)).trim(),
    href: '#properties', title: grade === null ? undefined : conditionLabel(grade),
  })
  return parts
}
