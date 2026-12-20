import type { Drawing, ProjectFinalApproval, StoredRow } from '../types'
import { breakdown, computeKpis, projectLabel, visibleCategories } from './derive'
import { APPROVAL_LABELS, CATEGORY_LABELS, DISCIPLINE_LABELS, KIND_LABELS, METHOD_LABELS, PHASE_LABELS, SUBMISSION_LABELS, UNSPECIFIED } from './labels'

const v = (x: string | null | undefined) => x ?? ''

export function registerColumns(d: Drawing): Record<string, string | number> {
  return {
    'المشروع': projectLabel(d.projectName),
    'رقم المخطط': d.drawingNo,
    'اسم المخطط': v(d.drawingTitle),
    'المرحلة': d.phase ? PHASE_LABELS[d.phase] : UNSPECIFIED,
    'التخصص': d.discipline ? DISCIPLINE_LABELS[d.discipline] : UNSPECIFIED,
    'أحدث مراجعة': v(d.currentRevision),
    'عدد المراجعات': d.history.length,
    'حالة التسليم': d.submissionStatus ? SUBMISSION_LABELS[d.submissionStatus] : UNSPECIFIED,
    'حالة الاعتماد': d.approvalStatus ? APPROVAL_LABELS[d.approvalStatus] : UNSPECIFIED,
    'التصنيف': CATEGORY_LABELS[d.category],
    'ملاحظة التصنيف': v(d.categoryNote),
    'تاريخ التسليم': v(d.submissionDate),
    'تاريخ الاعتماد': v(d.approvalDate),
    'الحالة كما وردت': v(d.rawStatus),
    'في سجل المخططات المطلوبة': d.inRequiredRegister ? 'نعم' : 'لا',
    'المصدر': d.currentSources.map((s) => `${s.fileName} — ${s.location}`).join(' ؛ '),
  }
}

function historyColumns(r: StoredRow): Record<string, string> {
  return {
    'النوع': KIND_LABELS[r.kind],
    'المشروع': projectLabel(r.projectName),
    'رقم المخطط': v(r.drawingNo),
    'اسم المخطط': v(r.drawingTitle),
    'المرحلة': r.phase ? PHASE_LABELS[r.phase] : '',
    'التخصص': r.discipline ? DISCIPLINE_LABELS[r.discipline] : '',
    'المراجعة': v(r.revision),
    'حالة التسليم': r.submissionStatus ? SUBMISSION_LABELS[r.submissionStatus] : '',
    'حالة الاعتماد': r.approvalStatus ? APPROVAL_LABELS[r.approvalStatus] : r.kind === 'final_approval' ? (r.finalApprovalGranted ? 'اعتماد نهائي ممنوح' : 'اعتماد نهائي غير ممنوح') : '',
    'الحالة كما وردت': v(r.rawStatus),
    'تاريخ التسليم': v(r.submissionDate),
    'تاريخ الاعتماد': v(r.approvalDate),
    'الملف المصدر': r.source.fileName,
    'الموقع في الملف': r.source.location,
    'طريقة الاستخراج': METHOD_LABELS[r.source.method],
    'النص الأصلي': v(r.source.excerpt),
    'حقول مستنتجة من السياق': r.inferred.join(', '),
  }
}

function download(blob: Blob, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}

function stamp() {
  return new Date().toISOString().slice(0, 10)
}

export function toCsv(records: Record<string, string | number>[]): string {
  if (!records.length) return ''
  const headers = Object.keys(records[0])
  const esc = (x: unknown) => {
    const s = String(x ?? '')
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  return [headers.map(esc).join(','), ...records.map((r) => headers.map((h) => esc(r[h])).join(','))].join('\r\n')
}

export function exportCsv(drawings: Drawing[]) {
  const csv = toCsv(drawings.map(registerColumns))
  download(new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' }), `submittal-register-${stamp()}.csv`)
}

export async function exportExcel(drawings: Drawing[], rows: StoredRow[], finals: ProjectFinalApproval[], filterNote: string) {
  const ExcelJS = (await import('exceljs')).default
  const wb = new ExcelJS.Workbook()
  wb.creator = 'Engineering Submittals Dashboard'
  wb.created = new Date()
  const header = { font: { bold: true, color: { argb: 'FFFFFFFF' } }, fill: { type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb: 'FF0F4C45' } } }

  // ---- Summary
  const k = computeKpis(drawings)
  const s = wb.addWorksheet('ملخص الحالة', { views: [{ rightToLeft: true }] })
  s.columns = [{ width: 34 }, { width: 14 }, { width: 14 }, { width: 14 }, { width: 14 }, { width: 14 }, { width: 14 }, { width: 14 }, { width: 14 }]
  s.addRow(['ملخص حالة تسليمات واعتمادات المخططات']).font = { bold: true, size: 14 }
  s.addRow([`تاريخ التقرير: ${stamp()}`])
  s.addRow([`نطاق البيانات: ${filterNote}`])
  s.addRow([])
  const kh = s.addRow(['المؤشر', 'القيمة'])
  kh.eachCell((c) => Object.assign(c, { style: { ...c.style, ...header } }))
  const kpiRows: [string, number | string][] = [
    ['إجمالي المخططات', k.totalDrawings],
    ['إجمالي التسليمات (مخططات مقدمة)', k.submitted],
    ['المعتمدة', k.approved],
    ['قيد المراجعة', k.under_review],
    ['المطلوب تعديلها (تشمل المعتمد مع ملاحظات)', k.revise],
    ['المرفوضة', k.rejected],
    ...(k.hasRequiredRegister ? [['لم تُقدَّم', k.not_submitted] as [string, number]] : []),
    ['حالة غير محددة', k.unknown],
    ['نسبة الاعتماد (المعتمدة ÷ المقدمة)', k.approvalRate === null ? '—' : `${(k.approvalRate * 100).toFixed(1)}%`],
  ]
  kpiRows.forEach((r) => s.addRow(r))

  const addBreakdown = (title: string, items: ReturnType<typeof breakdown>) => {
    s.addRow([])
    s.addRow([title]).font = { bold: true }
    const cats = visibleCategories(k.hasRequiredRegister)
    const h = s.addRow(['', 'الإجمالي', ...cats.map((c) => CATEGORY_LABELS[c]), 'نسبة الاعتماد'])
    h.eachCell((c) => Object.assign(c, { style: { ...c.style, ...header } }))
    for (const b of items) {
      const sub = b.submitted
      s.addRow([b.name, b.total, ...cats.map((c) => b.counts[c]), sub ? `${((b.counts.approved / sub) * 100).toFixed(1)}%` : '—'])
    }
  }
  addBreakdown('حسب المشروع', breakdown(drawings, (d) => projectLabel(d.projectName)))
  addBreakdown('حسب المرحلة', breakdown(drawings, (d) => (d.phase ? PHASE_LABELS[d.phase] : UNSPECIFIED)))
  addBreakdown('حسب التخصص', breakdown(drawings, (d) => (d.discipline ? DISCIPLINE_LABELS[d.discipline] : UNSPECIFIED)))

  s.addRow([])
  s.addRow(['الاعتماد النهائي للمشاريع (من حالة صريحة في البيانات فقط)']).font = { bold: true }
  const fh = s.addRow(['المشروع', 'الحالة', 'التاريخ', 'النص كما ورد', 'المصدر'])
  fh.eachCell((c) => Object.assign(c, { style: { ...c.style, ...header } }))
  const projects = [...new Set(drawings.map((d) => projectLabel(d.projectName)))]
  for (const p of projects) {
    const f = finals.find((x) => projectLabel(x.projectName) === p)
    s.addRow([p, f ? (f.granted ? 'معتمد نهائيًا' : 'غير معتمد نهائيًا بعد') : 'لا توجد حالة اعتماد نهائي صريحة', f?.date ?? '', f?.rawStatus ?? '', f ? `${f.source.fileName} — ${f.source.location}` : ''])
  }

  // ---- Register
  const reg = wb.addWorksheet('السجل التفصيلي', { views: [{ rightToLeft: true, state: 'frozen', ySplit: 1 }] })
  const regRows = drawings.map(registerColumns)
  if (regRows.length) {
    reg.columns = Object.keys(regRows[0]).map((h) => ({ header: h, key: h, width: Math.max(12, Math.min(40, h.length + 6)) }))
    regRows.forEach((r) => reg.addRow(r))
    reg.getRow(1).eachCell((c) => Object.assign(c, { style: { ...c.style, ...header } }))
    reg.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: reg.columns.length } }
  }

  // ---- Revisions & sources (only those of the exported drawings)
  const keys = new Set(drawings.flatMap((d) => d.history.map((h) => h.id)))
  const hist = wb.addWorksheet('سجل المراجعات والمصادر', { views: [{ rightToLeft: true, state: 'frozen', ySplit: 1 }] })
  const histRows = rows.filter((r) => keys.has(r.id) || r.kind !== 'submittal').map(historyColumns)
  if (histRows.length) {
    hist.columns = Object.keys(histRows[0]).map((h) => ({ header: h, key: h, width: Math.max(12, Math.min(45, h.length + 6)) }))
    histRows.forEach((r) => hist.addRow(r))
    hist.getRow(1).eachCell((c) => Object.assign(c, { style: { ...c.style, ...header } }))
  }

  const buf = await wb.xlsx.writeBuffer()
  download(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `submittals-report-${stamp()}.xlsx`)
}

export function exportBackup(rows: StoredRow[], batches: unknown[]) {
  const data = { app: 'engineering-submittals-dashboard', version: 1, exportedAt: new Date().toISOString(), rows, batches }
  download(new Blob([JSON.stringify(data)], { type: 'application/json' }), `submittals-backup-${stamp()}.json`)
}
