import { useState } from 'react'
import { BarChart3, Table2 } from 'lucide-react'
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { Breakdown } from '../lib/derive'
import { CATEGORY_COLORS, CATEGORY_LABELS, CATEGORY_ORDER } from '../lib/labels'
import type { StatusCategory } from '../types'

const pct = (n: number, d: number) => (d ? `${Math.round((n / d) * 100)}%` : '—')

export function Legend({ categories }: { categories: StatusCategory[] }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-2" aria-label="مفتاح الألوان">
      {categories.map((c) => (
        <li key={c} className="flex items-center gap-1.5">
          <span className="inline-block size-2.5 rounded-sm" style={{ background: CATEGORY_COLORS[c] }} />
          {CATEGORY_LABELS[c]}
        </li>
      ))}
    </ul>
  )
}

interface TipProps {
  active?: boolean
  payload?: { payload: Breakdown }[]
}

function BreakdownTooltip({ active, payload }: TipProps) {
  if (!active || !payload?.length) return null
  const b = payload[0].payload
  return (
    <div className="rounded-lg border border-line bg-white p-2.5 text-xs shadow-lg" dir="rtl">
      <p className="mb-1.5 font-semibold text-ink">{b.name}</p>
      <table className="tabular">
        <tbody>
          {CATEGORY_ORDER.filter((c) => b.counts[c]).map((c) => (
            <tr key={c}>
              <td className="pl-3">
                <span className="me-1.5 inline-block size-2 rounded-sm" style={{ background: CATEGORY_COLORS[c] }} />
                {CATEGORY_LABELS[c]}
              </td>
              <td className="pl-2 font-medium">{b.counts[c]}</td>
              <td className="text-ink-2">{pct(b.counts[c], b.total)}</td>
            </tr>
          ))}
          <tr className="border-t border-line">
            <td className="pt-1 font-medium">الإجمالي</td>
            <td className="pt-1 font-medium">{b.total}</td>
            <td />
          </tr>
        </tbody>
      </table>
    </div>
  )
}

export function BreakdownChart({ title, data, maxBars = 12 }: { title: string; data: Breakdown[]; maxBars?: number }) {
  const [asTable, setAsTable] = useState(false)
  const sorted = [...data].sort((a, b) => b.total - a.total)
  const shown = sorted.slice(0, maxBars)
  const used = CATEGORY_ORDER.filter((c) => data.some((d) => d.counts[c]))
  const rows = shown.map((b) => ({ ...b, ...Object.fromEntries(CATEGORY_ORDER.map((c) => [c, b.counts[c]])) }))
  const height = Math.max(140, shown.length * 38 + 40)
  return (
    <section className="card p-4" aria-label={title}>
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-ink">{title}</h3>
        <button className="btn-secondary !px-2 !py-1 text-xs" onClick={() => setAsTable(!asTable)} aria-pressed={asTable}>
          {asTable ? <BarChart3 className="size-3.5" /> : <Table2 className="size-3.5" />}
          {asTable ? 'رسم بياني' : 'جدول'}
        </button>
      </div>
      {asTable ? (
        <div className="overflow-x-auto">
          <table className="tabular w-full text-xs">
            <thead>
              <tr className="border-b border-line text-ink-2">
                <th className="py-1.5 text-right font-medium">البند</th>
                <th className="px-2 font-medium">الإجمالي</th>
                {used.map((c) => (
                  <th key={c} className="px-2 font-medium">
                    {CATEGORY_LABELS[c]}
                  </th>
                ))}
                <th className="px-2 font-medium">نسبة الاعتماد</th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((b) => (
                <tr key={b.name} className="border-b border-line/60">
                  <td className="py-1.5">{b.name}</td>
                  <td className="px-2 text-center font-medium">{b.total}</td>
                  {used.map((c) => (
                    <td key={c} className="px-2 text-center">
                      {b.counts[c]}
                    </td>
                  ))}
                  <td className="px-2 text-center">{pct(b.counts.approved, b.total - b.counts.not_submitted)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <>
          <Legend categories={used} />
          <div style={{ height }} className="mt-2" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={rows} layout="vertical" margin={{ top: 4, right: 8, bottom: 4, left: 8 }} barCategoryGap={10}>
                <CartesianGrid horizontal={false} stroke="#e7e7e7" />
                <XAxis type="number" reversed allowDecimals={false} tick={{ fontSize: 11, fill: '#666' }} axisLine={{ stroke: '#c2c2c2' }} tickLine={false} />
                <YAxis type="category" dataKey="name" orientation="right" width={175} tick={{ fontSize: 12, fill: '#1c2321' }} axisLine={false} tickLine={false} tickFormatter={(s: string) => (s.length > 26 ? `${s.slice(0, 25)}…` : s)} />
                <Tooltip content={<BreakdownTooltip />} cursor={{ fill: 'rgba(15,76,69,0.06)' }} />
                {used.map((c) => (
                  <Bar key={c} dataKey={c} stackId="s" fill={CATEGORY_COLORS[c]} stroke="#fff" strokeWidth={2} maxBarSize={22} isAnimationActive={false} />
                ))}
              </BarChart>
            </ResponsiveContainer>
          </div>
          {sorted.length > maxBars && <p className="mt-1 text-xs text-ink-2">يُعرض أعلى {maxBars} بندًا — اعرض الجدول لرؤية الكل.</p>}
        </>
      )}
    </section>
  )
}

export function StatusDonut({ counts, total }: { counts: Record<StatusCategory, number>; total: number }) {
  const data = CATEGORY_ORDER.filter((c) => counts[c]).map((c) => ({ key: c, name: CATEGORY_LABELS[c], value: counts[c] }))
  return (
    <section className="card p-4" aria-label="توزيع حالات الاعتماد">
      <h3 className="mb-2 text-sm font-semibold text-ink">توزيع الحالة الحالية للمخططات</h3>
      <div className="flex flex-wrap items-center gap-4">
        <div className="relative size-44 shrink-0">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie data={data} dataKey="value" nameKey="name" innerRadius="66%" outerRadius="100%" paddingAngle={data.length > 1 ? 1.5 : 0} stroke="#fff" strokeWidth={2} isAnimationActive={false}>
                {data.map((d) => (
                  <Cell key={d.key} fill={CATEGORY_COLORS[d.key]} />
                ))}
              </Pie>
              <Tooltip formatter={(v, n) => [`${v} (${pct(Number(v), total)})`, n]} contentStyle={{ direction: 'rtl', fontSize: 12, borderRadius: 8 }} />
            </PieChart>
          </ResponsiveContainer>
          <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
            <div>
              <div className="text-2xl font-semibold text-ink">{total}</div>
              <div className="text-[11px] text-ink-2">مخطط</div>
            </div>
          </div>
        </div>
        <ul className="tabular min-w-[180px] flex-1 space-y-1.5 text-sm">
          {data.map((d) => (
            <li key={d.key} className="flex items-center justify-between gap-3">
              <span className="flex items-center gap-2">
                <span className="inline-block size-2.5 rounded-sm" style={{ background: CATEGORY_COLORS[d.key] }} />
                {d.name}
              </span>
              <span className="text-ink-2">
                <span className="font-medium text-ink">{d.value}</span> · {pct(d.value, total)}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
