/**
 * Analysis rules
 *  - A drawing is identified by project + drawing number (or by title when no number exists),
 *    and by phase when the same number is used in more than one phase.
 *  - Revisions never multiply the count: each drawing is counted once.
 *  - The current status is the status of the latest documented revision
 *    (highest revision → latest date → latest import).
 *  - Drawing approval ≠ project final approval: the latter only comes from an explicit statement.
 */
import type { ApprovalStatus, Drawing, ExtractedRow, Filters, Phase, ProjectFinalApproval, StatusCategory, StoredRow } from '../types'
import { CATEGORY_ORDER, PHASE_ORDER, UNSPECIFIED } from './labels'
import { compareRevision, drawingKey, foldLabel, projectKey } from './normalize'

export const NONE = '__none__'

export function rowDrawingKey(r: Pick<ExtractedRow, 'projectName' | 'drawingNo' | 'drawingTitle'>): string | null {
  const id = r.drawingNo ? drawingKey(r.drawingNo) : r.drawingTitle ? `T:${foldLabel(r.drawingTitle)}` : null
  if (!id) return null
  return `${projectKey(r.projectName)}::${id}`
}

function rowDate(r: StoredRow): string {
  return [r.approvalDate, r.submissionDate].filter(Boolean).sort().pop() ?? ''
}

const DECISIONS: ApprovalStatus[] = ['approved', 'approved_as_noted', 'revise_resubmit', 'rejected']

/** Chronological order of records within the same revision. */
function sameRevOrder(a: StoredRow, b: StoredRow): number {
  const da = rowDate(a)
  const db = rowDate(b)
  if (da && db && da !== db) return da < db ? -1 : 1
  const wa = a.approvalStatus && DECISIONS.includes(a.approvalStatus) ? 1 : 0
  const wb = b.approvalStatus && DECISIONS.includes(b.approvalStatus) ? 1 : 0
  if (wa !== wb) return wa - wb
  return a.seq - b.seq
}

/** Overall order: revision, then date, then import order. Ascending (latest last). */
export function revisionOrder(a: StoredRow, b: StoredRow): number {
  const c = compareRevision(a.revision, b.revision)
  if (c !== 0) return c
  return sameRevOrder(a, b)
}

export function categoryOf(approval: ApprovalStatus | null, submission: StoredRow['submissionStatus']): { category: StatusCategory; note: string | null } {
  switch (approval) {
    case 'approved':
      return { category: 'approved', note: null }
    case 'approved_as_noted':
      return { category: 'revise', note: 'معتمد مع ملاحظات (Code B) يُحتسب ضمن المطلوب تعديلها' }
    case 'revise_resubmit':
      return { category: 'revise', note: null }
    case 'rejected':
      return { category: 'rejected', note: null }
    case 'under_review':
      return { category: 'under_review', note: null }
    case 'not_submitted':
      return { category: 'not_submitted', note: null }
  }
  if (submission === 'submitted' || submission === 'resubmitted') return { category: 'under_review', note: 'مُقدَّم ولا يوجد قرار مراجعة مسجل' }
  if (submission === 'not_submitted') return { category: 'not_submitted', note: null }
  return { category: 'unknown', note: 'لا تتوفر حالة تسليم أو اعتماد في المصدر' }
}

function phaseRank(p: Phase | null): number {
  return p ? PHASE_ORDER.indexOf(p) : -1
}

export function deriveDrawings(rows: StoredRow[]): Drawing[] {
  const groups = new Map<string, StoredRow[]>()
  for (const r of rows) {
    if (r.kind === 'final_approval') continue
    const k = rowDrawingKey(r)
    if (!k) continue
    const g = groups.get(k)
    if (g) g.push(r)
    else groups.set(k, [r])
  }

  // "not submitted" can only be established against a required-drawings register (MDL) of the project
  const registerProjects = new Set(rows.filter((r) => r.kind === 'required').map((r) => projectKey(r.projectName)))

  const drawings: Drawing[] = []
  for (const [key, all] of groups) {
    const phases = [...new Set(all.map((r) => r.phase).filter(Boolean))] as Phase[]
    const parts = new Map<string, StoredRow[]>()
    if (phases.length <= 1) parts.set(key, all)
    else {
      const latestPhase = phases.sort((a, b) => phaseRank(a) - phaseRank(b))[phases.length - 1]
      for (const r of all) {
        const p = r.phase ?? latestPhase
        const k = `${key}::${p}`
        parts.set(k, [...(parts.get(k) ?? []), r])
      }
    }
    for (const [k, group] of parts) drawings.push(buildDrawing(k, group, registerProjects))
  }
  return drawings.sort(
    (a, b) =>
      (a.projectName ?? '').localeCompare(b.projectName ?? '', 'ar') ||
      phaseRank(a.phase) - phaseRank(b.phase) ||
      a.drawingNo.localeCompare(b.drawingNo, 'en', { numeric: true }),
  )
}

function buildDrawing(key: string, group: StoredRow[], registerProjects: Set<string>): Drawing {
  const subs = group.filter((r) => r.kind === 'submittal').sort(revisionOrder)
  const reqs = group.filter((r) => r.kind === 'required').sort((a, b) => a.seq - b.seq)
  const history = [...subs].reverse()
  const pick = <K extends keyof StoredRow>(field: K): StoredRow[K] | null => {
    for (const r of history) if (r[field] !== null && r[field] !== undefined) return r[field]
    for (const r of [...reqs].reverse()) if (r[field] !== null && r[field] !== undefined) return r[field]
    return null
  }
  const any = history[0] ?? reqs[reqs.length - 1]

  const base = {
    key,
    projectName: pick('projectName'),
    drawingNo: any.drawingNo ?? '—',
    drawingTitle: pick('drawingTitle'),
    phase: pick('phase'),
    discipline: pick('discipline'),
    inRequiredRegister: reqs.length > 0,
    projectHasRegister: registerProjects.has(projectKey(pick('projectName'))),
    history,
  }

  if (!subs.length) {
    return {
      ...base,
      currentRevision: null,
      approvalStatus: null,
      submissionStatus: 'not_submitted',
      rawStatus: null,
      category: 'not_submitted',
      categoryNote: 'مدرج في سجل المخططات المطلوبة ولا يوجد له أي تسليم موثق',
      submissionDate: null,
      approvalDate: null,
      currentSources: reqs.map((r) => r.source),
    }
  }

  // records of the latest documented revision, merged chronologically (later values win)
  const latest = subs[subs.length - 1]
  const sameRev = subs.filter((r) => compareRevision(r.revision, latest.revision) === 0).sort(sameRevOrder)
  const merged: Partial<StoredRow> = {}
  for (const r of sameRev) {
    for (const f of ['approvalStatus', 'submissionStatus', 'rawStatus', 'submissionDate', 'approvalDate'] as const) {
      if (r[f] !== null && r[f] !== undefined) (merged as Record<string, unknown>)[f] = r[f]
    }
  }
  // An explicit decision recorded for this revision is not overridden by an undated "under review".
  const decision = [...sameRev].reverse().find((r) => r.approvalStatus && DECISIONS.includes(r.approvalStatus))
  if (decision && merged.approvalStatus === 'under_review') {
    const ur = [...sameRev].reverse().find((r) => r.approvalStatus === 'under_review')!
    if (!(rowDate(ur) && rowDate(decision) && rowDate(ur) > rowDate(decision))) merged.approvalStatus = decision.approvalStatus
  }
  let { category, note } = categoryOf(merged.approvalStatus ?? null, merged.submissionStatus ?? null)
  if (category === 'not_submitted' && !base.projectHasRegister) {
    // stated in the source, but without the project's register it is not counted as "not submitted"
    category = 'unknown'
    note = 'ورد في المصدر أنه لم يُقدَّم، ولا يتوفر سجل مخططات مطلوبة للمشروع — لا يُحتسب ضمن «لم تُقدَّم» ولا ضمن التسليمات'
  }
  return {
    ...base,
    currentRevision: latest.revision,
    approvalStatus: merged.approvalStatus ?? null,
    submissionStatus: merged.submissionStatus ?? null,
    rawStatus: merged.rawStatus ?? null,
    category,
    categoryNote: note,
    submissionDate: merged.submissionDate ?? null,
    approvalDate: merged.approvalDate ?? null,
    currentSources: sameRev.map((r) => r.source),
  }
}

export function deriveFinalApprovals(rows: StoredRow[]): ProjectFinalApproval[] {
  const byProject = new Map<string, StoredRow>()
  for (const r of rows) {
    if (r.kind !== 'final_approval' || !r.projectName) continue
    const k = projectKey(r.projectName)
    const cur = byProject.get(k)
    if (!cur || (r.approvalDate ?? '') > (cur.approvalDate ?? '') || ((r.approvalDate ?? '') === (cur.approvalDate ?? '') && r.seq > cur.seq)) byProject.set(k, r)
  }
  return [...byProject.values()].map((r) => ({
    projectName: r.projectName!,
    granted: !!r.finalApprovalGranted,
    date: r.approvalDate,
    rawStatus: r.rawStatus,
    source: r.source,
  }))
}

// ------------------------------------------------------------------ KPIs
export interface Kpis {
  totalDrawings: number
  submitted: number
  approved: number
  under_review: number
  revise: number
  rejected: number
  not_submitted: number
  unknown: number
  /** approved / submitted (drawings that have at least one submission) */
  approvalRate: number | null
  /** At least one of the drawings belongs to a project with a required-drawings register (MDL). */
  hasRequiredRegister: boolean
}

export function computeKpis(drawings: Drawing[]): Kpis {
  const c: Record<StatusCategory, number> = { approved: 0, under_review: 0, revise: 0, rejected: 0, not_submitted: 0, unknown: 0 }
  for (const d of drawings) c[d.category]++
  const submitted = drawings.filter(isSubmitted).length
  return {
    totalDrawings: drawings.length,
    submitted,
    ...c,
    approvalRate: submitted ? c.approved / submitted : null,
    hasRequiredRegister: drawings.some((d) => d.projectHasRegister),
  }
}

export interface Breakdown {
  name: string
  total: number
  /** drawings counted as submittals (denominator of the approval rate) */
  submitted: number
  counts: Record<StatusCategory, number>
}

/** A drawing the source says was not submitted is never counted as a submittal. */
export function isSubmitted(d: Drawing): boolean {
  return d.category !== 'not_submitted' && d.submissionStatus !== 'not_submitted'
}

/** Status categories to show: «لم تُقدَّم» only when a required-drawings register (MDL) is available. */
export function visibleCategories(hasRequiredRegister: boolean): StatusCategory[] {
  return hasRequiredRegister ? CATEGORY_ORDER : CATEGORY_ORDER.filter((c) => c !== 'not_submitted')
}

export function breakdown(drawings: Drawing[], by: (d: Drawing) => string): Breakdown[] {
  const map = new Map<string, Breakdown>()
  for (const d of drawings) {
    const name = by(d)
    let b = map.get(name)
    if (!b) {
      b = { name, total: 0, submitted: 0, counts: Object.fromEntries(CATEGORY_ORDER.map((c) => [c, 0])) as Record<StatusCategory, number> }
      map.set(name, b)
    }
    b.total++
    if (isSubmitted(d)) b.submitted++
    b.counts[d.category]++
  }
  return [...map.values()]
}

// ------------------------------------------------------------------ filters
export function projectLabel(name: string | null): string {
  return name ?? UNSPECIFIED
}

export function applyFilters(drawings: Drawing[], f: Filters): Drawing[] {
  return drawings.filter((d) => {
    if (f.project && (f.project === NONE ? d.projectName !== null : projectKey(d.projectName) !== f.project)) return false
    if (f.phase && (f.phase === NONE ? d.phase !== null : d.phase !== f.phase)) return false
    if (f.discipline && (f.discipline === NONE ? d.discipline !== null : d.discipline !== f.discipline)) return false
    if (f.category && d.category !== f.category) return false
    return true
  })
}

export const EMPTY_FILTERS: Filters = { project: '', phase: '', discipline: '', category: '' }
