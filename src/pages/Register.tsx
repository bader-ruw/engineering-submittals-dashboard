import { ChevronDown, ChevronLeft, FileUp, Search } from 'lucide-react'
import { Fragment, useMemo, useState } from 'react'
import ExportButtons from '../components/ExportButtons'
import FilterBar from '../components/FilterBar'
import StatusBadge from '../components/StatusBadge'
import { categoryOf, projectLabel } from '../lib/derive'
import { APPROVAL_LABELS, DISCIPLINE_LABELS, METHOD_LABELS, PHASE_LABELS, SUBMISSION_LABELS, UNSPECIFIED } from '../lib/labels'
import { fold } from '../lib/normalize'
import { useData } from '../state/store'
import type { Drawing } from '../types'

type SortKey = 'project' | 'drawingNo' | 'title' | 'phase' | 'discipline' | 'revision' | 'status' | 'submissionDate' | 'approvalDate'
const PAGE = 50

const sortValue = (d: Drawing, k: SortKey): string => {
  switch (k) {
    case 'project': return d.projectName ?? '\uffff'
    case 'drawingNo': return d.drawingNo
    case 'title': return d.drawingTitle ?? '\uffff'
    case 'phase': return d.phase ?? 'z'
    case 'discipline': return d.discipline ? DISCIPLINE_LABELS[d.discipline] : '\uffff'
    case 'revision': return d.currentRevision ?? ''
    case 'status': return d.category
    case 'submissionDate': return d.submissionDate ?? ''
    case 'approvalDate': return d.approvalDate ?? ''
  }
}

const Dash = () => <span className="text-ink-2/60">—</span>

export default function Register({ onUpload }: { onUpload: () => void }) {
  const { drawings, filtered } = useData()
  const [q, setQ] = useState('')
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'project', dir: 1 })
  const [page, setPage] = useState(0)
  const [open, setOpen] = useState<string | null>(null)

  const rows = useMemo(() => {
    const needle = fold(q)
    const list = needle
      ? filtered.filter((d) => fold([d.projectName, d.drawingNo, d.drawingTitle, d.currentRevision, d.rawStatus, ...d.currentSources.map((s) => s.fileName)].join(' ')).includes(needle))
      : filtered
    return [...list].sort((a, b) => sort.dir * sortValue(a, sort.key).localeCompare(sortValue(b, sort.key), 'ar', { numeric: true }))
  }, [filtered, q, sort])

  const pages = Math.max(1, Math.ceil(rows.length / PAGE))
  const cur = Math.min(page, pages - 1)
  const view = rows.slice(cur * PAGE, cur * PAGE + PAGE)

  if (!drawings.length) {
    return (
      <div className="card mx-auto mt-10 max-w-xl p-10 text-center">
        <p className="text-ink-2">السجل فارغ. ارفع الملفات أولًا.</p>
        <button className="btn-primary mx-auto mt-4" onClick={onUpload}>
          <FileUp className="size-4" /> رفع الملفات
        </button>
      </div>
    )
  }

  const Th = ({ k, children, className = '' }: { k: SortKey; children: React.ReactNode; className?: string }) => (
    <th className={`whitespace-nowrap px-2 py-2.5 text-right font-medium ${className}`} aria-sort={sort.key === k ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'}>
      <button className="inline-flex items-center gap-1 hover:text-brand-700" onClick={() => setSort({ key: k, dir: sort.key === k ? ((sort.dir * -1) as 1 | -1) : 1 })}>
        {children}
        {sort.key === k && <span aria-hidden>{sort.dir === 1 ? '▲' : '▼'}</span>}
      </button>
    </th>
  )

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold">سجل التسليمات</h2>
          <p className="text-sm text-ink-2">كل صف مخطط واحد بحالته وفق أحدث مراجعة موثقة. اضغط على الصف لعرض سجل المراجعات ومصدر كل بيان.</p>
        </div>
        <ExportButtons />
      </div>
      <FilterBar />
      <div className="card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-3">
          <label className="relative block w-full max-w-sm">
            <Search className="pointer-events-none absolute top-1/2 right-2.5 size-4 -translate-y-1/2 text-ink-2" />
            <input
              className="field w-full pr-8"
              placeholder="بحث برقم المخطط أو الاسم أو المشروع أو الملف…"
              value={q}
              onChange={(e) => {
                setQ(e.target.value)
                setPage(0)
              }}
              aria-label="بحث"
            />
          </label>
          <span className="tabular text-sm text-ink-2" data-testid="register-count">
            {rows.length} مخطط
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="tabular w-full text-sm">
            <thead className="bg-brand-50/60 text-xs text-ink-2">
              <tr>
                <th className="w-8" />
                <Th k="project">المشروع</Th>
                <Th k="drawingNo">رقم المخطط</Th>
                <Th k="title">اسم المخطط</Th>
                <Th k="phase">المرحلة</Th>
                <Th k="discipline">التخصص</Th>
                <Th k="revision">المراجعة</Th>
                <Th k="status">الحالة</Th>
                <Th k="submissionDate">تاريخ التسليم</Th>
                <Th k="approvalDate">تاريخ الاعتماد</Th>
                <th className="px-2 py-2.5 text-right font-medium">المصدر</th>
              </tr>
            </thead>
            <tbody>
              {view.map((d) => {
                const isOpen = open === d.key
                return (
                  <Fragment key={d.key}>
                    <tr className={`cursor-pointer border-b border-line/70 hover:bg-brand-50/40 ${isOpen ? 'bg-brand-50/50' : ''}`} onClick={() => setOpen(isOpen ? null : d.key)}>
                      <td className="px-2 text-ink-2">{isOpen ? <ChevronDown className="size-4" /> : <ChevronLeft className="size-4" />}</td>
                      <td className="px-2 py-2">{projectLabel(d.projectName)}</td>
                      <td className="whitespace-nowrap px-2 font-medium" dir="ltr" style={{ textAlign: 'right' }}>{d.drawingNo}</td>
                      <td className="max-w-[260px] px-2">{d.drawingTitle ?? <Dash />}</td>
                      <td className="whitespace-nowrap px-2">{d.phase ? PHASE_LABELS[d.phase] : <Dash />}</td>
                      <td className="whitespace-nowrap px-2">{d.discipline ? DISCIPLINE_LABELS[d.discipline] : <Dash />}</td>
                      <td className="px-2 text-center">
                        {d.currentRevision ?? <Dash />}
                        {d.history.length > 1 && <span className="ms-1 text-[11px] text-ink-2">({d.history.length})</span>}
                      </td>
                      <td className="px-2" title={d.categoryNote ?? undefined}>
                        <StatusBadge category={d.category} label={d.approvalStatus ? APPROVAL_LABELS[d.approvalStatus] : undefined} />
                      </td>
                      <td className="whitespace-nowrap px-2">{d.submissionDate ?? <Dash />}</td>
                      <td className="whitespace-nowrap px-2">{d.approvalDate ?? <Dash />}</td>
                      <td className="max-w-[200px] truncate px-2 text-xs text-ink-2" title={d.currentSources.map((s) => `${s.fileName} — ${s.location}`).join('\n')}>
                        <bdi>{d.currentSources[0]?.fileName}</bdi>
                      </td>
                    </tr>
                    {isOpen && (
                      <tr className="border-b border-line bg-page/60">
                        <td />
                        <td colSpan={10} className="px-2 py-3">
                          {d.categoryNote && <p className="mb-2 text-xs text-ink-2">ملاحظة: {d.categoryNote}</p>}
                          {d.inRequiredRegister && <p className="mb-2 text-xs text-ink-2">المخطط مدرج في سجل المخططات المطلوبة.</p>}
                          {d.history.length ? (
                            <table className="w-full text-xs">
                              <thead className="text-ink-2">
                                <tr>
                                  <th className="py-1 text-right font-medium">المراجعة</th>
                                  <th className="text-right font-medium">حالة التسليم</th>
                                  <th className="text-right font-medium">حالة الاعتماد</th>
                                  <th className="text-right font-medium">الحالة كما وردت</th>
                                  <th className="text-right font-medium">تاريخ التسليم</th>
                                  <th className="text-right font-medium">تاريخ الاعتماد</th>
                                  <th className="text-right font-medium">المصدر</th>
                                </tr>
                              </thead>
                              <tbody>
                                {d.history.map((h, i) => (
                                  <tr key={h.id} className={`border-t border-line/60 ${i === 0 ? 'font-medium' : ''}`}>
                                    <td className="py-1.5">{h.revision ?? '—'} {i === 0 && <span className="rounded bg-brand-100 px-1 text-[10px] text-brand-700">الأحدث</span>}</td>
                                    <td>{h.submissionStatus ? SUBMISSION_LABELS[h.submissionStatus] : '—'}</td>
                                    <td>{h.approvalStatus ? <StatusBadge category={categoryOf(h.approvalStatus, h.submissionStatus).category} label={APPROVAL_LABELS[h.approvalStatus]} /> : '—'}</td>
                                    <td className="max-w-[200px] text-ink-2">{h.rawStatus ?? '—'}</td>
                                    <td>{h.submissionDate ?? '—'}</td>
                                    <td>{h.approvalDate ?? '—'}</td>
                                    <td className="text-ink-2" title={h.source.excerpt}>
                                      <bdi>{h.source.fileName}</bdi> — {h.source.location} <span className="rounded border border-line px-1">{METHOD_LABELS[h.source.method]}</span>
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          ) : (
                            <p className="text-xs text-ink-2">لا توجد تسليمات موثقة. المصدر: {d.currentSources.map((s) => `${s.fileName} — ${s.location}`).join('، ')}</p>
                          )}
                        </td>
                      </tr>
                    )}
                  </Fragment>
                )
              })}
              {!view.length && (
                <tr>
                  <td colSpan={11} className="p-8 text-center text-ink-2">
                    لا توجد نتائج مطابقة.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {pages > 1 && (
          <div className="flex items-center justify-between border-t border-line p-3 text-sm">
            <span className="text-ink-2">
              صفحة {cur + 1} من {pages}
            </span>
            <div className="flex gap-2">
              <button className="btn-secondary" disabled={cur === 0} onClick={() => setPage(cur - 1)}>
                السابق
              </button>
              <button className="btn-secondary" disabled={cur >= pages - 1} onClick={() => setPage(cur + 1)}>
                التالي
              </button>
            </div>
          </div>
        )}
      </div>
      <p className="text-xs text-ink-2">{UNSPECIFIED}: البيان غير متوفر في المصدر ولم يُفترض.</p>
    </div>
  )
}
