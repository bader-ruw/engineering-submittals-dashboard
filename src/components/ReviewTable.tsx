import { AlertTriangle, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { confirmKindChange } from '../lib/kind'
import { APPROVAL_LABELS, DISCIPLINE_LABELS, KIND_LABELS, METHOD_LABELS, PHASE_LABELS, SUBMISSION_LABELS } from '../lib/labels'
import type { ApprovalStatus, Discipline, ExtractedRow, FieldKey, Phase, RowKind, SubmissionStatus } from '../types'

export function rowProblem(r: ExtractedRow): string | null {
  if (r.kind === 'final_approval') return r.projectName ? null : 'اسم المشروع مطلوب لبيان الاعتماد النهائي'
  if (!r.drawingNo && !r.drawingTitle) return 'يلزم رقم المخطط أو اسمه'
  return null
}

const PAGE = 25

interface Props {
  rows: ExtractedRow[]
  onChange: (rows: ExtractedRow[]) => void
}

export default function ReviewTable({ rows, onChange }: Props) {
  const [page, setPage] = useState(0)
  const pages = Math.max(1, Math.ceil(rows.length / PAGE))
  const cur = Math.min(page, pages - 1)
  const view = rows.slice(cur * PAGE, cur * PAGE + PAGE)

  const update = (id: string, patch: Partial<ExtractedRow>, field?: FieldKey) =>
    onChange(rows.map((r) => (r.id === id ? { ...r, ...patch, inferred: field ? r.inferred.filter((f) => f !== field) : r.inferred } : r)))
  const remove = (id: string) => onChange(rows.filter((r) => r.id !== id))

  const cls = (r: ExtractedRow, f: FieldKey) => (r.inferred.includes(f) ? 'inferred' : '')
  const tip = (r: ExtractedRow, f: FieldKey) => (r.inferred.includes(f) ? 'قيمة مستنتجة من سياق الملف (عنوان، اسم الورقة، رمز رقم المخطط…) — تحقق منها' : undefined)

  const text = (r: ExtractedRow, f: 'projectName' | 'drawingNo' | 'drawingTitle' | 'revision', width: string, ltr = false) => (
    <td className={`px-1 ${cls(r, f)}`} title={tip(r, f)}>
      <input
        className={`cell-input ${width}`}
        dir={ltr ? 'ltr' : undefined}
        value={r[f] ?? ''}
        placeholder="—"
        aria-label={f}
        onChange={(e) => update(r.id, { [f]: e.target.value.trim() === '' ? null : e.target.value }, f)}
      />
    </td>
  )
  const date = (r: ExtractedRow, f: 'submissionDate' | 'approvalDate') => (
    <td className={`px-1 ${cls(r, f)}`} title={tip(r, f)}>
      <input type="date" className="cell-input w-[130px]" value={r[f] ?? ''} aria-label={f} onChange={(e) => update(r.id, { [f]: e.target.value || null }, f)} />
    </td>
  )
  function select<T extends string>(r: ExtractedRow, f: FieldKey, value: T | null, labels: Record<T, string>, width: string) {
    return (
      <td className={`px-1 ${cls(r, f)}`} title={tip(r, f)}>
        <select className={`cell-input ${width}`} value={value ?? ''} aria-label={f} onChange={(e) => update(r.id, { [f]: (e.target.value || null) as T | null }, f)}>
          <option value="">—</option>
          {(Object.keys(labels) as T[]).map((k) => (
            <option key={k} value={k}>
              {labels[k]}
            </option>
          ))}
        </select>
      </td>
    )
  }

  return (
    <div>
      <div className="overflow-x-auto">
        <table className="tabular w-full text-[13px]" data-testid="review-table">
          <thead className="bg-page text-xs text-ink-2">
            <tr>
              <th className="px-1 py-2 text-right font-medium">النوع</th>
              <th className="px-1 text-right font-medium">المشروع</th>
              <th className="px-1 text-right font-medium">رقم المخطط</th>
              <th className="px-1 text-right font-medium">اسم المخطط</th>
              <th className="px-1 text-right font-medium">المرحلة</th>
              <th className="px-1 text-right font-medium">التخصص</th>
              <th className="px-1 text-right font-medium">المراجعة</th>
              <th className="px-1 text-right font-medium">حالة التسليم</th>
              <th className="px-1 text-right font-medium">حالة الاعتماد</th>
              <th className="px-1 text-right font-medium">تاريخ التسليم</th>
              <th className="px-1 text-right font-medium">تاريخ الاعتماد</th>
              <th className="px-1 text-right font-medium">المصدر</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {view.map((r) => {
              const problem = rowProblem(r)
              const isReq = r.kind === 'required'
              const isFinal = r.kind === 'final_approval'
              return (
                <tr key={r.id} className={`border-b border-line/70 align-top ${problem ? 'bg-red-50/60' : ''}`}>
                  <td className="px-1">
                    <select className="cell-input w-[120px]" value={r.kind} aria-label="kind" onChange={(e) => {
                        const kind = e.target.value as RowKind
                        if (confirmKindChange([r], kind)) update(r.id, { kind })
                      }}>
                      {(Object.keys(KIND_LABELS) as RowKind[]).map((k) => (
                        <option key={k} value={k}>
                          {KIND_LABELS[k]}
                        </option>
                      ))}
                    </select>
                    {problem && (
                      <div className="flex items-center gap-1 px-1 text-[11px] text-red-700">
                        <AlertTriangle className="size-3" />
                        {problem}
                      </div>
                    )}
                  </td>
                  {text(r, 'projectName', 'w-[150px]')}
                  {isFinal ? (
                    <td colSpan={7} className="px-2 py-1.5 text-xs">
                      <label className="inline-flex items-center gap-2">
                        <input type="checkbox" checked={!!r.finalApprovalGranted} onChange={(e) => update(r.id, { finalApprovalGranted: e.target.checked })} />
                        اعتماد نهائي ممنوح للمشروع
                      </label>
                      <div className="mt-1 text-ink-2">النص: {r.rawStatus ?? '—'}</div>
                    </td>
                  ) : (
                    <>
                      {text(r, 'drawingNo', 'w-[130px]', true)}
                      {text(r, 'drawingTitle', 'w-[200px]')}
                      {select<Phase>(r, 'phase', r.phase, PHASE_LABELS, 'w-[130px]')}
                      {select<Discipline>(r, 'discipline', r.discipline, DISCIPLINE_LABELS, 'w-[105px]')}
                      {text(r, 'revision', 'w-[55px]', true)}
                      {isReq ? (
                        <td colSpan={2} className="px-2 text-xs text-ink-2">
                          مخطط مطلوب — يُحتسب «لم يُقدَّم» إن لم يوجد له تسليم
                        </td>
                      ) : (
                        <>
                          {select<SubmissionStatus>(r, 'submissionStatus', r.submissionStatus, SUBMISSION_LABELS, 'w-[100px]')}
                          {select<ApprovalStatus>(r, 'approvalStatus', r.approvalStatus, APPROVAL_LABELS, 'w-[150px]')}
                        </>
                      )}
                    </>
                  )}
                  {isReq ? <td colSpan={2} /> : <>{date(r, 'submissionDate')}{date(r, 'approvalDate')}</>}
                  <td className="max-w-[220px] px-1 py-1.5 text-[11px] leading-snug text-ink-2" title={r.source.excerpt}>
                    <span className="me-1 rounded border border-line px-1">{METHOD_LABELS[r.source.method]}</span>
                    {r.source.location}
                    {r.rawStatus && !isFinal && <div className="truncate">«{r.rawStatus}»</div>}
                  </td>
                  <td className="px-1">
                    <button className="rounded p-1 text-ink-2 hover:bg-red-50 hover:text-red-700" onClick={() => remove(r.id)} aria-label="حذف السجل" title="حذف السجل">
                      <Trash2 className="size-4" />
                    </button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {pages > 1 && (
        <div className="flex items-center justify-end gap-2 p-2 text-xs">
          <span className="text-ink-2">
            صفحة {cur + 1} من {pages}
          </span>
          <button className="btn-secondary !py-1" disabled={cur === 0} onClick={() => setPage(cur - 1)}>
            السابق
          </button>
          <button className="btn-secondary !py-1" disabled={cur >= pages - 1} onClick={() => setPage(cur + 1)}>
            التالي
          </button>
        </div>
      )}
    </div>
  )
}
