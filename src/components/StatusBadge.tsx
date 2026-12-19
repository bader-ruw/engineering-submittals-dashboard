import { CheckCircle2, CircleDashed, CircleHelp, Clock, PencilLine, XCircle } from 'lucide-react'
import { CATEGORY_COLORS, CATEGORY_LABELS } from '../lib/labels'
import type { StatusCategory } from '../types'

const ICONS: Record<StatusCategory, typeof CheckCircle2> = {
  approved: CheckCircle2,
  under_review: Clock,
  revise: PencilLine,
  rejected: XCircle,
  not_submitted: CircleDashed,
  unknown: CircleHelp,
}

export default function StatusBadge({ category, label }: { category: StatusCategory; label?: string }) {
  const Icon = ICONS[category]
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-line bg-white px-2 py-0.5 text-xs font-medium text-ink">
      <Icon className="size-3.5" style={{ color: CATEGORY_COLORS[category] === '#cbd2db' ? '#8a94a3' : CATEGORY_COLORS[category] }} aria-hidden />
      {label ?? CATEGORY_LABELS[category]}
    </span>
  )
}
