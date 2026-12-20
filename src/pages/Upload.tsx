import { CheckCircle2, Database, Download, FileUp, FlaskConical, Loader2, RotateCcw, Trash2, Upload as UploadIcon, X } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import ReviewTable, { rowProblem } from '../components/ReviewTable'
import type { Backup } from '../lib/db'
import { exportBackup } from '../lib/export'
import { interpret } from '../lib/extract/interpret'
import { confirmKindChange } from '../lib/kind'
import { ACCEPT, detectKind, readFile } from '../lib/extract/readers'
import { KIND_LABELS } from '../lib/labels'
import { useData } from '../state/store'
import type { ExtractedRow, RowKind } from '../types'

type JobStatus = 'queued' | 'processing' | 'review' | 'committed' | 'error'
interface Job {
  id: string
  file: File
  status: JobStatus
  progress?: string
  ratio?: number
  rows: ExtractedRow[]
  /** Kind of each row as detected from the file's content (to restore «كما استُخرج تلقائيًا»). */
  autoKinds?: Record<string, RowKind>
  /** File-level kind chosen by the user ('' = as detected). */
  kindMode?: '' | RowKind
  warnings: string[]
  summary?: string
  error?: string
  result?: { added: number; duplicates: number }
}

export const SAMPLE_FILES = [
  '01-master-drawing-list.xlsx',
  '02-riyada-school-submittal-log.xlsx',
  '03-health-center-consultant-review.csv',
  '04-transmittal-TR-045.docx',
  '05-monthly-progress-report.pptx',
  '06-municipal-building-review-sheet.pdf',
  '07-scanned-asbuilt-register.png',
  '08-final-approval-letter.docx',
]

const KIND_TEXT: Record<string, string> = { excel: 'Excel', csv: 'CSV', word: 'Word', powerpoint: 'PowerPoint', pdf: 'PDF', image: 'صورة', unsupported: 'غير مدعوم' }

let jobCounter = 0

export default function Upload({ onDone }: { onDone: () => void }) {
  const { commit, batches, removeBatch, clear, restore, rows: storedRows } = useData()
  const [jobs, setJobs] = useState<Job[]>([])
  const [drag, setDrag] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const restoreRef = useRef<HTMLInputElement>(null)
  const [message, setMessage] = useState<string | null>(null)

  const patch = useCallback((id: string, p: Partial<Job>) => setJobs((js) => js.map((j) => (j.id === id ? { ...j, ...p } : j))), [])

  const addFiles = (files: FileList | File[]) => {
    const list = Array.from(files)
    setJobs((js) => [...js, ...list.map((file) => ({ id: `job${++jobCounter}`, file, status: 'queued' as JobStatus, rows: [], warnings: [] }))])
  }

  // process the queue one file at a time
  const busy = jobs.some((j) => j.status === 'processing')
  useEffect(() => {
    if (busy) return
    const next = jobs.find((j) => j.status === 'queued')
    if (!next) return
    patch(next.id, { status: 'processing', progress: 'بدء القراءة…' })
    ;(async () => {
      try {
        const parsed = await readFile(next.file, (progress, ratio) => patch(next.id, { progress, ratio }))
        const res = interpret(parsed)
        const autoKinds = Object.fromEntries(res.rows.map((r) => [r.id, r.kind]))
        patch(next.id, { status: 'review', rows: res.rows, autoKinds, kindMode: '', warnings: res.warnings, summary: res.summary, progress: undefined })
      } catch (e) {
        patch(next.id, { status: 'error', error: e instanceof Error ? e.message : String(e) })
      }
    })()
  }, [jobs, busy, patch])

  const loadSamples = async () => {
    const base = import.meta.env.BASE_URL
    const files = await Promise.all(
      SAMPLE_FILES.map(async (name) => {
        const res = await fetch(`${base}sample-data/${name}`)
        if (!res.ok) throw new Error(name)
        return new File([await res.blob()], name)
      }),
    )
    addFiles(files)
  }

  const commitJob = async (job: Job) => {
    const valid = job.rows.filter((r) => !rowProblem(r))
    const cleaned = valid.map((r) =>
      r.kind === 'required' ? { ...r, approvalStatus: null, submissionStatus: null, submissionDate: null, approvalDate: null, rawStatus: null } : r,
    )
    const batch = await commit(job.file.name, job.file.size, cleaned)
    patch(job.id, { status: 'committed', result: { added: batch.rowCount, duplicates: batch.skippedDuplicates } })
  }

  const setKindAll = (job: Job, mode: '' | RowKind) => {
    const auto = job.autoKinds ?? {}
    if (mode === '') {
      // back to the classification detected from the file's content
      patch(job.id, { kindMode: '', rows: job.rows.map((r) => (auto[r.id] ? { ...r, kind: auto[r.id] } : r)) })
      return
    }
    const affected = job.rows.filter((r) => r.kind !== 'final_approval')
    if (!confirmKindChange(affected, mode)) return
    patch(job.id, { kindMode: mode, rows: job.rows.map((r) => (r.kind === 'final_approval' ? r : { ...r, kind: mode })) })
  }

  const fillProject = (job: Job, name: string) =>
    patch(job.id, { rows: job.rows.map((r) => (r.projectName ? r : { ...r, projectName: name })) })

  const reviewJobs = jobs.filter((j) => j.status === 'review')

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-semibold">رفع الملفات</h2>
        <p className="text-sm text-ink-2">
          يقرأ النظام النصوص والجداول والصور (OCR) دون الحاجة لقالب موحد، ثم يعرض البيانات المستخرجة لمراجعتها وتعديلها قبل اعتمادها في لوحة المؤشرات. تتم المعالجة بالكامل داخل المتصفح.
        </p>
      </div>

      <div
        className={`card flex flex-col items-center justify-center gap-3 border-2 border-dashed p-8 text-center transition-colors ${drag ? 'border-brand-500 bg-brand-50' : 'border-line'}`}
        onDragOver={(e) => {
          e.preventDefault()
          setDrag(true)
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault()
          setDrag(false)
          if (e.dataTransfer.files.length) addFiles(e.dataTransfer.files)
        }}
      >
        <UploadIcon className="size-9 text-brand-500" />
        <div>
          <p className="font-medium">اسحب الملفات وأفلتها هنا أو اخترها من جهازك</p>
          <p className="text-xs text-ink-2">الصيغ المدعومة: Excel، CSV، Word، PowerPoint، PDF (نصي أو ممسوح ضوئيًا)، الصور (PNG، JPG) — يمكن رفع عدة ملفات معًا</p>
        </div>
        <div className="flex flex-wrap justify-center gap-2">
          <button className="btn-primary" onClick={() => inputRef.current?.click()}>
            <FileUp className="size-4" /> اختيار ملفات
          </button>
          <button className="btn-secondary" onClick={() => loadSamples().catch((e) => setMessage(`تعذر تحميل ملف العينة: ${e.message}`))}>
            <FlaskConical className="size-4" /> تجربة بملفات العينة
          </button>
        </div>
        <input
          ref={inputRef}
          type="file"
          multiple
          accept={ACCEPT}
          className="hidden"
          data-testid="file-input"
          onChange={(e) => {
            if (e.target.files?.length) addFiles(e.target.files)
            e.target.value = ''
          }}
        />
      </div>
      {message && (
        <p className="rounded-lg border border-line bg-white px-3 py-2 text-sm">
          {message}{' '}
          <button className="text-ink-2" onClick={() => setMessage(null)} aria-label="إغلاق">
            <X className="inline size-3.5" />
          </button>
        </p>
      )}

      {jobs.length > 0 && (
        <section className="space-y-3" aria-label="الملفات">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold">الملفات المرفوعة ({jobs.length})</h3>
            <div className="flex gap-2">
              {reviewJobs.length > 1 && (
                <button className="btn-primary" onClick={async () => {
                  for (const j of reviewJobs) await commitJob(j)
                }}>
                  <CheckCircle2 className="size-4" /> اعتماد جميع الملفات المراجَعة ({reviewJobs.length})
                </button>
              )}
              {jobs.some((j) => j.status === 'committed') && (
                <button className="btn-secondary" onClick={onDone}>
                  عرض لوحة المؤشرات
                </button>
              )}
            </div>
          </div>
          {jobs.map((job) => (
            <JobCard
              key={job.id}
              job={job}
              onRows={(rows) => patch(job.id, { rows })}
              onCommit={() => commitJob(job)}
              onDiscard={() => setJobs((js) => js.filter((j) => j.id !== job.id))}
              onKindAll={(k) => setKindAll(job, k)}
              onFillProject={(n) => fillProject(job, n)}
            />
          ))}
        </section>
      )}

      <section className="card p-4" aria-label="إدارة البيانات">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 font-semibold">
            <Database className="size-4 text-brand-600" /> البيانات المعتمدة في لوحة المؤشرات
          </h3>
          <div className="flex flex-wrap gap-2">
            <button className="btn-secondary" disabled={!storedRows.length} onClick={() => exportBackup(storedRows, batches)}>
              <Download className="size-4" /> نسخة احتياطية
            </button>
            <button className="btn-secondary" onClick={() => restoreRef.current?.click()}>
              <RotateCcw className="size-4" /> استعادة نسخة
            </button>
            <button
              className="btn-danger"
              disabled={!batches.length}
              onClick={async () => {
                if (confirm('سيتم حذف جميع البيانات المعتمدة من هذا المتصفح. هل تريد المتابعة؟')) await clear()
              }}
            >
              <Trash2 className="size-4" /> حذف جميع البيانات
            </button>
            <input
              ref={restoreRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={async (e) => {
                const f = e.target.files?.[0]
                e.target.value = ''
                if (!f) return
                try {
                  await restore(JSON.parse(await f.text()) as Backup)
                  setMessage('تمت استعادة النسخة الاحتياطية.')
                } catch (err) {
                  setMessage(err instanceof Error ? err.message : 'تعذرت الاستعادة')
                }
              }}
            />
          </div>
        </div>
        {batches.length ? (
          <table className="tabular w-full text-sm" data-testid="batches">
            <thead className="text-xs text-ink-2">
              <tr className="border-b border-line">
                <th className="py-2 text-right font-medium">الملف</th>
                <th className="text-right font-medium">تاريخ الاعتماد</th>
                <th className="font-medium">السجلات المضافة</th>
                <th className="font-medium">مكررة تم تجاهلها</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {[...batches].reverse().map((b) => (
                <tr key={b.id} className="border-b border-line/60">
                  <td className="py-2"><bdi>{b.fileName}</bdi></td>
                  <td>{new Date(b.importedAt).toLocaleString('ar-SA-u-nu-latn', { dateStyle: 'medium', timeStyle: 'short', calendar: 'gregory' })}</td>
                  <td className="text-center">{b.rowCount}</td>
                  <td className="text-center">{b.skippedDuplicates}</td>
                  <td className="text-left">
                    <button
                      className="rounded p-1 text-ink-2 hover:bg-red-50 hover:text-red-700"
                      aria-label={`حذف ${b.fileName}`}
                      title="حذف بيانات هذا الملف"
                      onClick={async () => {
                        if (confirm(`حذف السجلات المستخرجة من «${b.fileName}»؟`)) await removeBatch(b.id)
                      }}
                    >
                      <Trash2 className="size-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="text-sm text-ink-2">لم يتم اعتماد أي ملف بعد.</p>
        )}
      </section>
    </div>
  )
}

function JobCard({
  job,
  onRows,
  onCommit,
  onDiscard,
  onKindAll,
  onFillProject,
}: {
  job: Job
  onRows: (rows: ExtractedRow[]) => void
  onCommit: () => Promise<void>
  onDiscard: () => void
  onKindAll: (k: '' | RowKind) => void
  onFillProject: (name: string) => void
}) {
  const [project, setProject] = useState('')
  const [saving, setSaving] = useState(false)
  const kind = detectKind(job.file)
  const problems = job.rows.filter((r) => rowProblem(r)).length
  const counts = job.rows.reduce<Record<string, number>>((m, r) => ({ ...m, [r.kind]: (m[r.kind] ?? 0) + 1 }), {})
  const missingProject = job.rows.filter((r) => !r.projectName).length

  return (
    <article className="card overflow-hidden" data-testid="job" data-file={job.file.name} data-status={job.status}>
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-page/50 px-4 py-3">
        <div className="min-w-0">
          <p className="truncate font-medium"><bdi>{job.file.name}</bdi></p>
          <p className="text-xs text-ink-2">
            {KIND_TEXT[kind]} · {(job.file.size / 1024).toFixed(0)} KB
            {job.summary && ` · قُرئ: ${job.summary}`}
          </p>
        </div>
        <div className="flex items-center gap-2 text-sm">
          {job.status === 'queued' && <span className="text-ink-2">بانتظار المعالجة…</span>}
          {job.status === 'processing' && (
            <span className="flex items-center gap-2 text-brand-700">
              <Loader2 className="size-4 animate-spin" /> {job.progress}
              {job.ratio !== undefined && <span className="tabular">{Math.round(job.ratio * 100)}%</span>}
            </span>
          )}
          {job.status === 'error' && <span className="text-red-700">تعذرت القراءة: {job.error}</span>}
          {job.status === 'committed' && (
            <span className="flex items-center gap-1.5 text-green-800" data-testid="committed">
              <CheckCircle2 className="size-4" /> اعتُمد: أضيف {job.result?.added} سجل
              {job.result?.duplicates ? ` وتم تجاهل ${job.result.duplicates} سجل مكرر` : ''}
            </span>
          )}
          {job.status === 'review' && (
            <>
              <span className="tabular text-ink-2" data-testid="row-count">
                {job.rows.length} سجل
              </span>
              <button
                className="btn-primary"
                disabled={saving || job.rows.length - problems === 0}
                onClick={async () => {
                  setSaving(true)
                  try {
                    await onCommit()
                  } finally {
                    setSaving(false)
                  }
                }}
              >
                <CheckCircle2 className="size-4" /> اعتماد في لوحة المؤشرات
              </button>
            </>
          )}
          {job.status !== 'processing' && job.status !== 'committed' && (
            <button className="btn-secondary" onClick={onDiscard}>
              تجاهل
            </button>
          )}
        </div>
      </header>
      {job.status === 'review' && (
        <div className="space-y-3 p-4">
          <div className="flex flex-wrap gap-2 text-xs">
            {Object.entries(counts).map(([k, n]) => (
              <span key={k} className="rounded-full bg-brand-50 px-2.5 py-1 text-brand-800">
                {KIND_LABELS[k as RowKind]}: <span className="tabular font-medium">{n}</span>
              </span>
            ))}
            <span className="rounded-full bg-[#fff7e6] px-2.5 py-1 text-amber-900">الخلايا المظللة: قيم مستنتجة من سياق الملف</span>
          </div>
          {job.warnings.length > 0 && (
            <ul className="list-inside list-disc rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              {job.warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
              {problems > 0 && <li>{problems} سجل غير مكتمل لن يُعتمد ما لم يُصحَّح.</li>}
            </ul>
          )}
          <div className="flex flex-wrap items-end gap-3 text-xs">
            <label className="flex flex-col gap-1 text-ink-2">
              نوع بيانات الملف
              <select className="field" value={job.kindMode ?? ''} aria-label="نوع بيانات الملف" onChange={(e) => onKindAll(e.target.value as '' | RowKind)}>
                <option value="">كما استُخرج تلقائيًا</option>
                <option value="submittal">سجل تسليمات / اعتمادات</option>
                <option value="required">سجل المخططات المطلوبة (MDL)</option>
              </select>
            </label>
            {missingProject > 0 && (
              <form
                className="flex items-end gap-2"
                onSubmit={(e) => {
                  e.preventDefault()
                  if (project.trim()) onFillProject(project.trim())
                }}
              >
                <label className="flex flex-col gap-1 text-ink-2">
                  اسم المشروع للسجلات الفارغة ({missingProject})
                  <input className="field" value={project} onChange={(e) => setProject(e.target.value)} placeholder="اكتب اسم المشروع" />
                </label>
                <button className="btn-secondary" type="submit">
                  تطبيق
                </button>
              </form>
            )}
          </div>
          {job.rows.length ? <ReviewTable rows={job.rows} onChange={onRows} /> : <p className="text-sm text-ink-2">لا توجد سجلات مستخرجة.</p>}
        </div>
      )}
    </article>
  )
}
