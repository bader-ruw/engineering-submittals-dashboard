import { FileSpreadsheet, FileText, Printer } from 'lucide-react'
import { useState } from 'react'
import { exportCsv, exportExcel } from '../lib/export'
import { useData } from '../state/store'
import { describeFilters, useProjectOptions } from './FilterBar'

export default function ExportButtons() {
  const { filtered, rows, finals, filters } = useData()
  const { options } = useProjectOptions()
  const [busy, setBusy] = useState(false)
  const note = describeFilters(filters, options.find(([k]) => k === filters.project)?.[1])
  return (
    <div className="flex flex-wrap gap-2">
      <button
        className="btn-secondary"
        disabled={!filtered.length || busy}
        onClick={async () => {
          setBusy(true)
          try {
            await exportExcel(filtered, rows, finals, note)
          } finally {
            setBusy(false)
          }
        }}
      >
        <FileSpreadsheet className="size-4 text-brand-600" />
        {busy ? 'جارٍ التصدير…' : 'تصدير Excel'}
      </button>
      <button className="btn-secondary" disabled={!filtered.length} onClick={() => window.print()}>
        <Printer className="size-4 text-brand-600" />
        تقرير PDF
      </button>
      <button className="btn-secondary" disabled={!filtered.length} onClick={() => exportCsv(filtered)}>
        <FileText className="size-4 text-brand-600" />
        CSV
      </button>
    </div>
  )
}
