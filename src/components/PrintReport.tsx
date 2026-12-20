import { useMemo } from 'react'
import { breakdown, computeKpis, projectLabel, visibleCategories } from '../lib/derive'
import { registerColumns } from '../lib/export'
import { CATEGORY_LABELS, DISCIPLINE_LABELS, PHASE_LABELS, UNSPECIFIED } from '../lib/labels'
import { projectKey } from '../lib/normalize'
import { useData } from '../state/store'
import { describeFilters, useProjectOptions } from './FilterBar'

/** Printable report (summary + detailed register). Shown only when printing / saving as PDF. */
export default function PrintReport() {
  const { filtered, finals, filters } = useData()
  const { options } = useProjectOptions()
  const k = useMemo(() => computeKpis(filtered), [filtered])
  if (!filtered.length) return null
  const cats = visibleCategories(k.hasRequiredRegister)
  const tables: [string, ReturnType<typeof breakdown>][] = [
    ['حسب المشروع', breakdown(filtered, (d) => projectLabel(d.projectName))],
    ['حسب المرحلة', breakdown(filtered, (d) => (d.phase ? PHASE_LABELS[d.phase] : UNSPECIFIED))],
    ['حسب التخصص', breakdown(filtered, (d) => (d.discipline ? DISCIPLINE_LABELS[d.discipline] : UNSPECIFIED))],
  ]
  const projects = [...new Map(filtered.map((d) => [projectKey(d.projectName), d.projectName])).entries()]
  const cols = ['المشروع', 'رقم المخطط', 'اسم المخطط', 'المرحلة', 'التخصص', 'أحدث مراجعة', 'حالة الاعتماد', 'التصنيف', 'تاريخ التسليم', 'تاريخ الاعتماد', 'المصدر']
  return (
    <div className="print-only text-[10pt]" dir="rtl">
      <h1 className="text-[16pt] font-bold">تقرير حالة تسليمات واعتمادات المخططات الهندسية</h1>
      <p>
        تاريخ التقرير: <bdi>{new Date().toISOString().slice(0, 10)}</bdi> — نطاق البيانات: {describeFilters(filters, options.find(([x]) => x === filters.project)?.[1])}
      </p>
      <h2 className="mt-3 font-semibold">ملخص الحالة</h2>
      <table className="print-table">
        <tbody>
          <tr>
            <th>إجمالي التسليمات</th><th>المعتمدة</th><th>قيد المراجعة</th><th>المطلوب تعديلها</th><th>المرفوضة</th>{k.hasRequiredRegister && <th>لم تُقدَّم</th>}<th>غير محددة</th><th>نسبة الاعتماد</th>
          </tr>
          <tr>
            <td>{k.submitted}</td><td>{k.approved}</td><td>{k.under_review}</td><td>{k.revise}</td><td>{k.rejected}</td>
            {k.hasRequiredRegister && <td>{k.not_submitted}</td>}<td>{k.unknown}</td>
            <td>{k.approvalRate === null ? '—' : `${(k.approvalRate * 100).toFixed(1)}%`}</td>
          </tr>
        </tbody>
      </table>
      {tables.map(([title, data]) => (
        <div key={title}>
          <h2 className="mt-3 font-semibold">{title}</h2>
          <table className="print-table">
            <thead>
              <tr>
                <th>البند</th><th>الإجمالي</th>
                {cats.map((c) => <th key={c}>{CATEGORY_LABELS[c]}</th>)}
              </tr>
            </thead>
            <tbody>
              {data.map((b) => (
                <tr key={b.name}>
                  <td>{b.name}</td><td>{b.total}</td>
                  {cats.map((c) => <td key={c}>{b.counts[c]}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
      <h2 className="mt-3 font-semibold">الاعتماد النهائي للمشاريع</h2>
      <table className="print-table">
        <tbody>
          {projects.map(([key, name]) => {
            const f = finals.find((x) => projectKey(x.projectName) === key)
            return (
              <tr key={key}>
                <td>{projectLabel(name)}</td>
                <td>{f ? (f.granted ? <>معتمد نهائيًا {f.date && <bdi>({f.date})</bdi>}</> : 'غير معتمد نهائيًا بعد') : 'لا توجد حالة اعتماد نهائي صريحة'}</td>
                <td>{f ? <><bdi>{f.source.fileName}</bdi> — {f.source.location}</> : ''}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <h2 className="print-break font-semibold">السجل التفصيلي ({filtered.length} مخطط)</h2>
      <table className="print-table">
        <thead>
          <tr>{cols.map((c) => <th key={c}>{c}</th>)}</tr>
        </thead>
        <tbody>
          {filtered.map((d) => {
            const r = registerColumns(d)
            return (
              <tr key={d.key}>
                {cols.map((c) => <td key={c}><bdi>{String(r[c] ?? '')}</bdi></td>)}
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
