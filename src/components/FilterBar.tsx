import { RotateCcw } from 'lucide-react'
import { useMemo } from 'react'
import { applyFilters, EMPTY_FILTERS, NONE, visibleCategories } from '../lib/derive'
import { CATEGORY_LABELS, DISCIPLINE_LABELS, PHASE_LABELS, PHASE_ORDER, UNSPECIFIED } from '../lib/labels'
import { projectKey } from '../lib/normalize'
import { useData } from '../state/store'
import type { Discipline, Filters } from '../types'

export function describeFilters(f: Filters, projectName?: string): string {
  const parts: string[] = []
  if (f.project) parts.push(`المشروع: ${f.project === NONE ? UNSPECIFIED : projectName ?? f.project}`)
  if (f.phase) parts.push(`المرحلة: ${f.phase === NONE ? UNSPECIFIED : PHASE_LABELS[f.phase as keyof typeof PHASE_LABELS]}`)
  if (f.discipline) parts.push(`التخصص: ${f.discipline === NONE ? UNSPECIFIED : DISCIPLINE_LABELS[f.discipline as Discipline]}`)
  if (f.category) parts.push(`الحالة: ${CATEGORY_LABELS[f.category as keyof typeof CATEGORY_LABELS]}`)
  return parts.length ? parts.join('، ') : 'جميع البيانات'
}

export function useProjectOptions() {
  const { drawings } = useData()
  return useMemo(() => {
    const m = new Map<string, string>()
    let hasNone = false
    for (const d of drawings) {
      if (!d.projectName) hasNone = true
      else if (!m.has(projectKey(d.projectName))) m.set(projectKey(d.projectName), d.projectName)
    }
    return { options: [...m.entries()].sort((a, b) => a[1].localeCompare(b[1], 'ar')), hasNone }
  }, [drawings])
}

export default function FilterBar() {
  const { filters, setFilters, drawings } = useData()
  const { options, hasNone } = useProjectOptions()
  const disciplines = useMemo(() => {
    const s = new Set(drawings.map((d) => d.discipline))
    return s
  }, [drawings])
  const phases = useMemo(() => new Set(drawings.map((d) => d.phase)), [drawings])
  // «لم تُقدَّم» is offered only when the selected project(s) have a required-drawings register (MDL)
  const hasRegister = useMemo(
    () => drawings.some((d) => d.projectHasRegister && (!filters.project || applyFilters([d], { ...EMPTY_FILTERS, project: filters.project }).length > 0)),
    [drawings, filters.project],
  )
  const set = (k: keyof Filters) => (e: React.ChangeEvent<HTMLSelectElement>) => setFilters({ ...filters, [k]: e.target.value })
  const active = Object.values(filters).some(Boolean)

  return (
    <div className="card flex flex-wrap items-end gap-3 p-3" role="search" aria-label="الفلاتر">
      <label className="flex min-w-[200px] flex-1 flex-col gap-1 text-xs text-ink-2">
        المشروع
        <select className="field" value={filters.project} onChange={set('project')} aria-label="المشروع">
          <option value="">كل المشاريع</option>
          {options.map(([k, name]) => (
            <option key={k} value={k}>
              {name}
            </option>
          ))}
          {hasNone && <option value={NONE}>{UNSPECIFIED}</option>}
        </select>
      </label>
      <label className="flex min-w-[170px] flex-col gap-1 text-xs text-ink-2">
        المرحلة
        <select className="field" value={filters.phase} onChange={set('phase')} aria-label="المرحلة">
          <option value="">كل المراحل</option>
          {PHASE_ORDER.filter((p) => phases.has(p)).map((p) => (
            <option key={p} value={p}>
              {PHASE_LABELS[p]}
            </option>
          ))}
          {phases.has(null) && <option value={NONE}>{UNSPECIFIED}</option>}
        </select>
      </label>
      <label className="flex min-w-[150px] flex-col gap-1 text-xs text-ink-2">
        التخصص الهندسي
        <select className="field" value={filters.discipline} onChange={set('discipline')} aria-label="التخصص الهندسي">
          <option value="">كل التخصصات</option>
          {(Object.keys(DISCIPLINE_LABELS) as Discipline[])
            .filter((d) => disciplines.has(d))
            .map((d) => (
              <option key={d} value={d}>
                {DISCIPLINE_LABELS[d]}
              </option>
            ))}
          {disciplines.has(null) && <option value={NONE}>{UNSPECIFIED}</option>}
        </select>
      </label>
      <label className="flex min-w-[150px] flex-col gap-1 text-xs text-ink-2">
        حالة الاعتماد
        <select className="field" value={filters.category} onChange={set('category')} aria-label="حالة الاعتماد">
          <option value="">كل الحالات</option>
          {visibleCategories(hasRegister || filters.category === 'not_submitted').map((c) => (
            <option key={c} value={c}>
              {CATEGORY_LABELS[c]}
            </option>
          ))}
        </select>
      </label>
      <button className="btn-secondary" disabled={!active} onClick={() => setFilters(EMPTY_FILTERS)}>
        <RotateCcw className="size-4" />
        إعادة الضبط
      </button>
    </div>
  )
}
