import { BadgeCheck, FileUp, ShieldCheck, ShieldQuestion } from 'lucide-react'
import { useMemo } from 'react'
import { BreakdownChart, StatusDonut } from '../components/Charts'
import ExportButtons from '../components/ExportButtons'
import FilterBar from '../components/FilterBar'
import StatusBadge from '../components/StatusBadge'
import { breakdown, computeKpis, isSubmitted, NONE, projectLabel } from '../lib/derive'
import { CATEGORY_COLORS, DISCIPLINE_LABELS, PHASE_LABELS, UNSPECIFIED } from '../lib/labels'
import { projectKey } from '../lib/normalize'
import { useData } from '../state/store'
import type { StatusCategory } from '../types'

function Kpi({ id, label, value, sub, category, onClick }: { id: string; label: string; value: string | number; sub?: string; category?: StatusCategory; onClick?: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!onClick}
      className="card group flex flex-col items-start gap-1 p-4 text-right transition-shadow enabled:hover:shadow-md disabled:cursor-default"
    >
      <span className="flex items-center gap-1.5 text-xs font-medium text-ink-2">
        {category && <span className="inline-block size-2.5 rounded-sm" style={{ background: CATEGORY_COLORS[category] }} />}
        {label}
      </span>
      <span className="text-[28px] font-semibold leading-none text-ink" data-kpi={id}>{value}</span>
      {sub && <span className="text-xs text-ink-2">{sub}</span>}
    </button>
  )
}

export default function Dashboard({ onUpload, onRegister }: { onUpload: () => void; onRegister: () => void }) {
  const { drawings, filtered, finals, filters, setFilters } = useData()
  const k = useMemo(() => computeKpis(filtered), [filtered])
  const byProject = useMemo(() => breakdown(filtered, (d) => projectLabel(d.projectName)), [filtered])
  const byPhase = useMemo(() => breakdown(filtered, (d) => (d.phase ? PHASE_LABELS[d.phase] : UNSPECIFIED)), [filtered])
  const byDisc = useMemo(() => breakdown(filtered, (d) => (d.discipline ? DISCIPLINE_LABELS[d.discipline] : UNSPECIFIED)), [filtered])

  const projects = useMemo(() => {
    const map = new Map<string, { name: string; key: string; total: number; submitted: number; approved: number }>()
    for (const d of filtered) {
      const key = d.projectName ? projectKey(d.projectName) : NONE
      const p = map.get(key) ?? { name: projectLabel(d.projectName), key, total: 0, submitted: 0, approved: 0 }
      p.total++
      if (isSubmitted(d)) p.submitted++
      if (d.category === 'approved') p.approved++
      map.set(key, p)
    }
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name, 'ar'))
  }, [filtered])

  if (!drawings.length) {
    return (
      <div className="card mx-auto mt-10 max-w-xl p-10 text-center">
        <FileUp className="mx-auto size-10 text-brand-500" />
        <h2 className="mt-3 text-lg font-semibold">لا توجد بيانات بعد</h2>
        <p className="mt-1 text-sm text-ink-2">ارفع سجلات التسليمات أو خطابات الإرسال أو تقارير الاعتماد (Excel، CSV، Word، PowerPoint، PDF، صور) ليقرأها النظام ويبني لوحة المؤشرات.</p>
        <button className="btn-primary mx-auto mt-5" onClick={onUpload}>
          <FileUp className="size-4" />
          رفع الملفات
        </button>
      </div>
    )
  }

  const pick = (category: StatusCategory) => () => {
    setFilters({ ...filters, category })
    onRegister()
  }
  const rate = k.approvalRate === null ? '—' : `${(k.approvalRate * 100).toFixed(1)}%`

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold">لوحة المؤشرات</h2>
          <p className="text-sm text-ink-2">الحالة الحالية لكل مخطط وفق أحدث مراجعة موثقة — كل مخطط يُحتسب مرة واحدة مهما تعددت مراجعاته.</p>
        </div>
        <ExportButtons />
      </div>
      <FilterBar />

      {filtered.length === 0 ? (
        <p className="card p-8 text-center text-ink-2">لا توجد مخططات مطابقة للفلاتر المحددة.</p>
      ) : (
        <>
          <section className={`grid grid-cols-2 gap-3 md:grid-cols-4 ${k.hasRequiredRegister ? 'xl:grid-cols-7' : 'xl:grid-cols-6'}`} aria-label="مؤشرات الأداء">
            <div className="card col-span-2 flex flex-col justify-between bg-brand-700 p-4 text-white md:col-span-1">
              <span className="text-xs font-medium text-white/80">نسبة الاعتماد</span>
              <span className="text-[40px] font-semibold leading-none" data-kpi="rate">{rate}</span>
              <span className="text-xs text-white/75">
                {k.approved} معتمد من {k.submitted} مخطط مقدم
              </span>
            </div>
            <Kpi id="submitted" label="إجمالي التسليمات" value={k.submitted} sub={`من أصل ${k.totalDrawings} مخطط`} />
            <Kpi id="approved" label="المعتمدة" value={k.approved} category="approved" onClick={pick('approved')} />
            <Kpi id="under_review" label="قيد المراجعة" value={k.under_review} category="under_review" onClick={pick('under_review')} />
            <Kpi id="revise" label="المطلوب تعديلها" value={k.revise} sub="تشمل المعتمد مع ملاحظات" category="revise" onClick={pick('revise')} />
            <Kpi id="rejected" label="المرفوضة" value={k.rejected} category="rejected" onClick={pick('rejected')} />
            {k.hasRequiredRegister && (
              <Kpi
                id="not_submitted"
                label="لم تُقدَّم"
                value={k.not_submitted}
                sub="وفق سجل المخططات المطلوبة"
                category="not_submitted"
                onClick={k.not_submitted ? pick('not_submitted') : undefined}
              />
            )}
          </section>
          {k.unknown > 0 && (
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
              {k.unknown} مخطط بدون حالة تسليم أو اعتماد في المصدر (لم تُفترض لها حالة).{' '}
              <button className="font-medium underline" onClick={pick('unknown')}>
                عرضها
              </button>
            </p>
          )}

          <div className="grid gap-4 lg:grid-cols-5">
            <div className="lg:col-span-2">
              <StatusDonut counts={{ approved: k.approved, under_review: k.under_review, revise: k.revise, rejected: k.rejected, not_submitted: k.not_submitted, unknown: k.unknown }} total={k.totalDrawings} />
            </div>
            <section className="card p-4 lg:col-span-3" aria-label="الاعتماد النهائي للمشاريع" data-testid="finals">
              <h3 className="text-sm font-semibold">الاعتماد النهائي للمشاريع</h3>
              <p className="mb-3 text-xs text-ink-2">منفصل عن اعتماد المخططات: يظهر فقط إذا ورد بيان صريح بالاعتماد النهائي في الملفات المرفوعة.</p>
              <div className="overflow-x-auto">
                <table className="tabular w-full text-sm">
                  <thead>
                    <tr className="border-b border-line text-xs text-ink-2">
                      <th className="py-2 text-right font-medium">المشروع</th>
                      <th className="px-2 font-medium">المخططات</th>
                      <th className="px-2 font-medium">اعتماد المخططات</th>
                      <th className="px-2 text-right font-medium">الاعتماد النهائي للمشروع</th>
                    </tr>
                  </thead>
                  <tbody>
                    {projects.map((p) => {
                      const f = finals.find((x) => projectKey(x.projectName) === p.key)
                      return (
                        <tr key={p.key} className="border-b border-line/60">
                          <td className="py-2 font-medium">{p.name}</td>
                          <td className="px-2 text-center">{p.total}</td>
                          <td className="px-2 text-center">
                            {p.approved}/{p.submitted} <span className="text-ink-2">({p.submitted ? Math.round((p.approved / p.submitted) * 100) : 0}%)</span>
                          </td>
                          <td className="px-2" title={f ? `${f.source.fileName} — ${f.source.location}${f.rawStatus ? `\n${f.rawStatus}` : ''}` : undefined}>
                            {f ? (
                              f.granted ? (
                                <span className="inline-flex items-center gap-1 text-green-800">
                                  <ShieldCheck className="size-4" /> معتمد نهائيًا {f.date && <span className="text-xs text-ink-2">({f.date})</span>}
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-amber-800">
                                  <ShieldQuestion className="size-4" /> غير معتمد نهائيًا بعد
                                </span>
                              )
                            ) : (
                              <span className="text-xs text-ink-2">لا توجد حالة اعتماد نهائي صريحة</span>
                            )}
                            {!f && p.submitted > 0 && p.approved === p.submitted && (
                              <span className="ms-2 inline-flex items-center gap-1 text-xs text-green-800">
                                <BadgeCheck className="size-3.5" /> جميع المخططات المقدمة معتمدة
                              </span>
                            )}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <BreakdownChart title="الحالة حسب المشروع" data={byProject} />
            <BreakdownChart title="الحالة حسب المرحلة" data={byPhase} />
          </div>
          <BreakdownChart title="الحالة حسب التخصص الهندسي" data={byDisc} />
          <p className="flex flex-wrap items-center gap-2 text-xs text-ink-2">
            مفتاح الحالات: <StatusBadge category="approved" /> <StatusBadge category="under_review" /> <StatusBadge category="revise" /> <StatusBadge category="rejected" />{k.hasRequiredRegister && <> <StatusBadge category="not_submitted" /></>}
          </p>
        </>
      )}
    </div>
  )
}
