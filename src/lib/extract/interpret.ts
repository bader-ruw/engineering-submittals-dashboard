/**
 * Template-free interpretation: finds header rows by vocabulary (Arabic + English), maps columns to
 * fields, and falls back to key/value and line patterns for free text. Nothing is invented: a value
 * that is not present stays null. Values taken from context (sheet name, heading, drawing-number
 * code, document header) are listed in `inferred` so the reviewer can see them.
 */
import type { Discipline, ExtractedRow, ExtractionMethod, FieldKey, Phase, RowKind } from '../../types'
import {
  cleanRevision,
  cleanText,
  disciplineFromDrawingNo,
  findDates,
  findDrawingNumbers,
  fold,
  foldLabel,
  parseDate,
  parseDiscipline,
  parsePhase,
  parseStatus,
  uid,
} from '../normalize'
import type { CellValue, ExtractionResult, ParsedFile, TableUnit, TextUnit } from './model'

// ------------------------------------------------------------------ vocabulary
const SYNONYMS: Record<FieldKey, string[]> = {
  projectName: ['project', 'project name', 'project title', 'اسم المشروع', 'المشروع', 'مشروع'],
  drawingNo: ['drawing no', 'drawing number', 'drawing num', 'dwg no', 'dwg number', 'dwg', 'drawing ref', 'drawing reference', 'drawing code', 'sheet no', 'sheet number', 'document no', 'document number', 'doc no', 'doc ref', 'document ref', 'ref no', 'reference no', 'رقم المخطط', 'رقم اللوحه', 'رقم الوثيقه', 'رقم الرسم', 'رقم المستند', 'رمز المخطط', 'المخطط رقم', 'رقم المخططات'],
  drawingTitle: ['drawing title', 'title', 'description', 'drawing name', 'sheet title', 'sheet name', 'document title', 'drawing description', 'اسم المخطط', 'عنوان المخطط', 'عنوان اللوحه', 'الوصف', 'وصف المخطط', 'العنوان', 'اسم اللوحه', 'البيان', 'المخطط'],
  phase: ['phase', 'stage', 'drawing type', 'submittal type', 'submission type', 'drawing stage', 'drawing category', 'type', 'المرحله', 'نوع المخطط', 'نوع التسليم', 'مرحله المخطط', 'النوع', 'نوع المخططات'],
  discipline: ['discipline', 'trade', 'specialty', 'speciality', 'التخصص', 'التخصص الهندسي', 'القسم', 'التخصصات'],
  revision: ['rev', 'revision', 'rev no', 'revision no', 'revision number', 'rev number', 'issue no', 'المراجعه', 'رقم المراجعه', 'الاصدار', 'رقم الاصدار', 'التعديل', 'رقم التعديل'],
  submissionStatus: ['submission status', 'submittal status', 'transmittal status', 'حاله التسليم', 'حاله التقديم', 'حاله الارسال'],
  approvalStatus: ['approval status', 'status', 'review status', 'consultant action', 'action code', 'review code', 'status code', 'approval code', 'code', 'result', 'review result', 'consultant response', 'consultant status', 'response', 'decision', 'حاله الاعتماد', 'الحاله', 'نتيجه المراجعه', 'قرار الاستشاري', 'رد الاستشاري', 'الاجراء', 'حاله المراجعه', 'الاعتماد', 'رمز الاعتماد'],
  submissionDate: ['submission date', 'date submitted', 'submitted on', 'submittal date', 'transmittal date', 'date of submission', 'submitted date', 'date sent', 'submitted', 'date in', 'received', 'تاريخ التسليم', 'تاريخ التقديم', 'تاريخ الارسال', 'تاريخ الاستلام'],
  approvalDate: ['approval date', 'review date', 'response date', 'returned date', 'date returned', 'reply date', 'date approved', 'approved date', 'date of approval', 'return date', 'returned', 'date out', 'approved on', 'تاريخ الاعتماد', 'تاريخ الرد', 'تاريخ المراجعه', 'تاريخ الموافقه', 'تاريخ القرار'],
}
const GENERIC_DATE = ['date', 'التاريخ', 'تاريخ']

const SYN_FOLDED: [FieldKey, string][] = (Object.entries(SYNONYMS) as [FieldKey, string[]][])
  .flatMap(([k, list]) => list.map((s) => [k, foldLabel(s)] as [FieldKey, string]))
  .sort((a, b) => b[1].length - a[1].length)

/** Map a header cell to a field. Matches whole words so that "rev" does not match "review". */
export function matchHeader(cell: unknown): FieldKey | null {
  const label = foldLabel(cell)
  if (!label || label.length > 45) return null
  const padded = ` ${label} `
  for (const [key, syn] of SYN_FOLDED) {
    if (!padded.includes(` ${syn} `)) continue
    if (key === 'projectName' && /\b(no|number|code|id|رقم|كود)\b/.test(label)) return null
    return key
  }
  return null
}

function isGenericDate(cell: unknown): boolean {
  const label = foldLabel(cell)
  return GENERIC_DATE.some((g) => label === foldLabel(g))
}

function cellText(v: CellValue): string {
  if (v === null || v === undefined) return ''
  if (v instanceof Date) return isNaN(v.getTime()) ? '' : v.toISOString().slice(0, 10)
  return cleanText(v)
}

// ------------------------------------------------------------------ context
interface Ctx {
  project: string | null
  phase: Phase | null
  discipline: Discipline | null
  submissionDate: string | null
}

const PROJECT_LINE = /^(?:project(?:\s*name|\s*title)?|اسم المشروع|المشروع|مشروع)\s*[:：\-–]\s*(.+)$/i

function projectFromLine(line: string): string | null {
  const s = cleanText(line)
  const m = s.match(PROJECT_LINE)
  if (!m) return null
  let v = m[1].split(/\s\|\s|\s{2,}|\t/)[0].trim()
  // cut trailing labels that commonly share the line ("Contract No: ...")
  v = v.split(/\s+(?:contract|contractor|consultant|owner|date|ref|العقد|المقاول|الاستشاري|المالك|التاريخ)\b\s*[:：]/i)[0].trim()
  v = v.replace(/[,;.\s]+$/, '')
  if (!v || v.length > 90) return null
  return v
}

// Wording that explicitly identifies a required-drawings register (MDL). Matched on folded text.
const REGISTER_MARKERS_LATIN = /\b(master (drawing|document|deliverables?) (list|register|schedule)|mdl|required drawings?( list| register)?|list of required drawings|drawings? to be submitted)\b/
const REGISTER_MARKERS_AR = ['سجل المخططات المطلوبة', 'قائمة المخططات المطلوبة', 'جدول المخططات المطلوبة', 'المخططات المطلوب تقديمها', 'سجل المخططات الرئيسي', 'القائمة الرئيسية للمخططات', 'قائمة المخططات الرئيسية'].map(fold)

/** Returns the source text that explicitly says this is a required-drawings register, if any. */
export function registerMarker(texts: string[]): string | null {
  for (const t of texts) {
    const s = cleanText(t)
    if (!s || s.length > 120) continue
    const f = fold(s)
    if (REGISTER_MARKERS_LATIN.test(f) || REGISTER_MARKERS_AR.some((m) => f.includes(m))) return s
  }
  return null
}

/** Update context from a free line ("Project: X", "Shop Drawings – Electrical"...). Returns true if it was a context-only line. */
function absorbContext(line: string, ctx: Ctx, allowPhaseDisc = true): void {
  const p = projectFromLine(line)
  if (p) {
    ctx.project = p
    return
  }
  if (!allowPhaseDisc) return
  const s = cleanText(line)
  if (s.length > 80) return
  const ph = parsePhase(s)
  if (ph) ctx.phase = ph
  const d = parseDiscipline(s)
  if (d) ctx.discipline = d
}

// ------------------------------------------------------------------ row builder
function emptyRow(source: ExtractedRow['source'], kind: RowKind = 'submittal'): ExtractedRow {
  return {
    id: uid('x'),
    kind,
    projectName: null,
    drawingNo: null,
    drawingTitle: null,
    phase: null,
    discipline: null,
    revision: null,
    submissionStatus: null,
    approvalStatus: null,
    rawStatus: null,
    submissionDate: null,
    approvalDate: null,
    source,
    inferred: [],
  }
}

/** Fill missing values from context and apply consistency rules. */
function finalizeRow(r: ExtractedRow, ctx: Ctx, allowDateFromCtx: boolean): ExtractedRow {
  if (!r.projectName && ctx.project) {
    r.projectName = ctx.project
    r.inferred.push('projectName')
  }
  if (r.kind !== 'final_approval') {
    if (!r.phase && ctx.phase) {
      r.phase = ctx.phase
      r.inferred.push('phase')
    }
    if (!r.discipline && ctx.discipline) {
      r.discipline = ctx.discipline
      r.inferred.push('discipline')
    }
    if (!r.discipline) {
      const d = disciplineFromDrawingNo(r.drawingNo)
      if (d) {
        r.discipline = d
        r.inferred.push('discipline')
      }
    }
  }
  if (r.kind === 'submittal') {
    if (allowDateFromCtx && !r.submissionDate && ctx.submissionDate) {
      r.submissionDate = ctx.submissionDate
      r.inferred.push('submissionDate')
    }
    // A consultant decision documents that the drawing was submitted.
    if (!r.submissionStatus && r.approvalStatus && r.approvalStatus !== 'not_submitted') {
      r.submissionStatus = 'submitted'
      r.inferred.push('submissionStatus')
    }
    if (!r.submissionStatus && r.submissionDate) {
      r.submissionStatus = 'submitted'
      r.inferred.push('submissionStatus')
    }
    if (r.approvalStatus === 'not_submitted') r.submissionStatus = 'not_submitted'
  }
  return r
}

function hasContent(r: ExtractedRow): boolean {
  return !!(r.drawingNo || r.drawingTitle)
}

// ------------------------------------------------------------------ tables
interface ColumnMap {
  cols: Partial<Record<FieldKey, number>>
  count: number
}

function mapHeaderRow(row: CellValue[]): ColumnMap {
  const cols: Partial<Record<FieldKey, number>> = {}
  let genericDate = -1
  row.forEach((cell, idx) => {
    const t = cellText(cell)
    if (!t) return
    const k = matchHeader(t)
    if (k && cols[k] === undefined) cols[k] = idx
    else if (!k && isGenericDate(t) && genericDate < 0) genericDate = idx
  })
  if (genericDate >= 0 && cols.submissionDate === undefined) cols.submissionDate = genericDate
  return { cols, count: Object.keys(cols).length }
}

function isHeader(map: ColumnMap): boolean {
  const c = map.cols
  const identifying = c.drawingNo !== undefined || c.drawingTitle !== undefined
  const informative = map.count >= 2
  return identifying && informative
}

function interpretTable(unit: TableUnit, fileName: string, ctxIn: Ctx, out: ExtractedRow[], warnings: string[], textFallback: (u: TextUnit) => void): void {
  const ctx: Ctx = { ...ctxIn }
  unit.context.forEach((c) => absorbContext(c, ctx))

  // find the first header row (scan the first 40 rows)
  let headerIdx = -1
  let map: ColumnMap = { cols: {}, count: 0 }
  for (let i = 0; i < Math.min(unit.rows.length, 40); i++) {
    const m = mapHeaderRow(unit.rows[i])
    if (isHeader(m) && m.count > map.count) {
      headerIdx = i
      map = m
      if (m.count >= 4) break
    }
  }

  const rowLabel = (i: number) => unit.rowLabels?.[i] ?? `صف ${i + 1}`
  const rowsToLines = (from: number, to: number): TextUnit => ({
    kind: 'text',
    location: unit.location,
    method: unit.method,
    context: unit.context,
    lines: unit.rows.slice(from, to).map((r) => {
      const cells = r.map(cellText).filter(Boolean)
      if (cells.length === 2 && (matchHeader(cells[0]) || /[:：]$/.test(cells[0]))) return `${cells[0].replace(/[:：]$/, '')}: ${cells[1]}`
      return cells.join(' | ')
    }),
    lineLabels: unit.rows.slice(from, to).map((_, k) => rowLabel(from + k)),
  })

  if (headerIdx < 0) {
    textFallback(rowsToLines(0, unit.rows.length))
    return
  }

  // rows above the header carry context (project name, phase…)
  const preHeader: string[] = []
  for (let i = 0; i < headerIdx; i++) {
    const cells = unit.rows[i].map(cellText).filter(Boolean)
    if (!cells.length) continue
    const joined = cells.length === 2 && (matchHeader(cells[0]) || /[:：]$/.test(cells[0])) ? `${cells[0].replace(/[:：]$/, '')}: ${cells[1]}` : cells.join(' ')
    absorbContext(joined, ctx)
    preHeader.push(joined)
    const d = cells.length === 2 && foldLabel(cells[0]).includes('تاريخ') ? parseDate(cells[1]) : null
    if (d) ctx.submissionDate = d
  }

  let cols = map.cols
  const statusCols = () => cols.approvalStatus !== undefined || cols.submissionStatus !== undefined || cols.submissionDate !== undefined || cols.approvalDate !== undefined
  // A table is a required-drawings register only when the source says so explicitly (sheet name,
  // title or heading). A plain list without status columns is NOT assumed to be one.
  const marker = registerMarker([...unit.context, ...preHeader])
  if (marker) warnings.push(`«${unit.location}»: صُنّف سجل مخططات مطلوبة لوروده صراحةً في المصدر: «${marker}».`)
  else if (!statusCols())
    warnings.push(`«${unit.location}»: لا يحتوي أعمدة حالة أو تواريخ، ولا يرد فيه ما يدل صراحةً على أنه سجل مخططات مطلوبة — استُخرجت سجلاته كتسليمات بحالة غير محددة دون افتراض حالة.`)
  const sectionCtx: Ctx = { ...ctx }
  let prev: ExtractedRow | null = null

  for (let i = headerIdx + 1; i < unit.rows.length; i++) {
    const row = unit.rows[i]
    const texts = row.map(cellText)
    const nonEmpty = texts.filter(Boolean)
    if (!nonEmpty.length) continue

    // repeated or new header
    const m = mapHeaderRow(row)
    if (isHeader(m) && m.count >= Math.min(3, map.count)) {
      cols = m.cols
      prev = null
      continue
    }

    const get = (k: FieldKey): CellValue => (cols[k] !== undefined ? row[cols[k]!] ?? null : null)
    const getT = (k: FieldKey) => cellText(get(k))

    const drawingNo = getT('drawingNo')
    const title = getT('drawingTitle')
    const statusText = getT('approvalStatus')
    const subText = getT('submissionStatus')

    // section rows: one cell of text, no drawing number → phase/discipline/project heading
    if (nonEmpty.length === 1 && !statusText && !subText && (!drawingNo || (!/\d/.test(drawingNo) && drawingNo === nonEmpty[0]))) {
      const s = nonEmpty[0]
      if (prev && title && title === s && prev.drawingTitle && !/[:：]/.test(s) && !parsePhase(s) && !parseDiscipline(s)) {
        // wrapped title continuation (PDF/OCR tables)
        prev.drawingTitle = `${prev.drawingTitle} ${s}`
        continue
      }
      const ph = parsePhase(s)
      const di = parseDiscipline(s)
      const pr = projectFromLine(s)
      if (ph) sectionCtx.phase = ph
      if (di) sectionCtx.discipline = di
      if (pr) sectionCtx.project = pr
      if (ph || di || pr) continue
    }

    const source = {
      fileName,
      location: `${unit.location} — ${rowLabel(i)}`,
      method: unit.method,
      excerpt: nonEmpty.join(' | ').slice(0, 240),
    }
    const st = parseStatus(statusText, true)
    const sub = parseStatus(subText)

    // project final-approval statement (no drawing)
    if (!drawingNo && (st.final || sub.final)) {
      const r = emptyRow(source, 'final_approval')
      r.projectName = getT('projectName') || null
      r.rawStatus = statusText || subText || null
      r.finalApprovalGranted = (st.final || sub.final) === 'granted'
      r.approvalDate = parseDate(get('approvalDate')) ?? parseDate(get('submissionDate'))
      out.push(finalizeRow(r, sectionCtx, false))
      continue
    }

    const r = emptyRow(source, marker ? 'required' : 'submittal')
    r.requiredEvidence = marker
    r.projectName = getT('projectName') || null
    r.drawingNo = drawingNo || null
    r.drawingTitle = title || null
    r.revision = cleanRevision(get('revision'))
    const phaseCell = getT('phase')
    r.phase = parsePhase(phaseCell, true)
    const discCell = getT('discipline')
    r.discipline = parseDiscipline(discCell, true)
    // status / dates exactly as written in the row
    const status: Partial<ExtractedRow> = {
      approvalStatus: sub.approval === 'not_submitted' ? 'not_submitted' : (st.approval ?? sub.approval),
      submissionStatus: sub.submission ?? st.submission ?? (sub.approval === 'not_submitted' ? 'not_submitted' : null),
      rawStatus: [statusText, subText].filter(Boolean).join(' / ') || null,
      submissionDate: parseDate(get('submissionDate')),
      approvalDate: parseDate(get('approvalDate')),
    }
    const hasStatusData = !!(status.approvalStatus || status.submissionStatus || status.rawStatus || status.submissionDate || status.approvalDate)
    if (!marker) Object.assign(r, status)
    if (!hasContent(r)) continue
    if (r.drawingNo && !/\d/.test(r.drawingNo) && !r.drawingTitle && !r.approvalStatus && !r.submissionStatus) continue
    // a title-only row directly under a drawing in a rebuilt table is a wrapped title
    if (!r.drawingNo && prev && !statusText && !subText && !r.revision && unit.method !== 'table' && prev.drawingTitle) {
      prev.drawingTitle = `${prev.drawingTitle} ${r.drawingTitle}`
      continue
    }
    finalizeRow(r, sectionCtx, true)
    out.push(r)
    prev = r
    // a register row that also carries a status/date keeps that information as its own submittal record
    if (marker && hasStatusData) {
      const s: ExtractedRow = { ...r, ...status, id: uid('x'), kind: 'submittal', requiredEvidence: null, inferred: r.inferred.filter((f) => f !== 'submissionStatus' && f !== 'submissionDate') }
      out.push(finalizeRow(s, sectionCtx, false))
    }
  }
}

// ------------------------------------------------------------------ free text
const KV_LINE = /^(.{2,45}?)\s*[:：]\s*(.+)$/

function interpretText(unit: TextUnit, fileName: string, ctx: Ctx, out: ExtractedRow[]): void {
  let kv: ExtractedRow | null = null
  const lineLabel = (i: number) => unit.lineLabels?.[i] ?? `سطر ${i + 1}`
  const src = (i: number, excerpt: string) => ({ fileName, location: `${unit.location} — ${lineLabel(i)}`, method: unit.method, excerpt: excerpt.slice(0, 240) })
  const flushKv = () => {
    if (kv && hasContent(kv)) out.push(finalizeRow(kv, ctx, true))
    kv = null
  }
  unit.context.forEach((c) => absorbContext(c, ctx))

  unit.lines.forEach((rawLine, i) => {
    const line = cleanText(rawLine)
    if (!line) return

    // 1) "Label: value" lines (transmittal forms, Word/PDF letters)
    const m = line.match(KV_LINE)
    if (m) {
      const label = foldLabel(m[1])
      if (/^(subject|re|ref|reference|الموضوع|موضوع|المرجع|الاشاره)$/.test(label)) {
        absorbContext(m[2], ctx)
        return
      }
      if (!kv && isGenericDate(m[1])) {
        ctx.submissionDate = parseDate(m[2]) ?? ctx.submissionDate
        return
      }
      const key = matchHeader(m[1])
      const value = m[2].split(/\s\|\s/)[0].trim()
      if (key === 'projectName') {
        flushKv()
        const p = projectFromLine(line)
        if (p) ctx.project = p
        return
      }
      if (key) {
        if (key === 'drawingNo') {
          flushKv()
          kv = emptyRow(src(i, line))
          kv.drawingNo = findDrawingNumbers(value)[0] ?? value.split(/\s/)[0]
          return
        }
        if (!kv) {
          // header-level information before any drawing: keep as context
          if (key === 'phase') ctx.phase = parsePhase(value, true) ?? ctx.phase
          else if (key === 'discipline') ctx.discipline = parseDiscipline(value, true) ?? ctx.discipline
          else if (key === 'submissionDate') ctx.submissionDate = parseDate(value) ?? ctx.submissionDate
          else if (key === 'approvalStatus' || key === 'submissionStatus') {
            const st = parseStatus(value, true)
            if (st.final) {
              const r = emptyRow(src(i, line), 'final_approval')
              r.rawStatus = value
              r.finalApprovalGranted = st.final === 'granted'
              r.approvalDate = findDates(line)[0]?.iso ?? null
              out.push(finalizeRow(r, ctx, false))
            }
          }
          return
        }
        const r: ExtractedRow = kv
        r.source.excerpt = `${r.source.excerpt ?? ''} | ${line}`.slice(0, 240)
        switch (key) {
          case 'drawingTitle': r.drawingTitle = value; break
          case 'revision': r.revision = cleanRevision(value); break
          case 'phase': r.phase = parsePhase(value, true); break
          case 'discipline': r.discipline = parseDiscipline(value, true); break
          case 'submissionDate': r.submissionDate = parseDate(value); break
          case 'approvalDate': r.approvalDate = parseDate(value); break
          case 'approvalStatus':
          case 'submissionStatus': {
            const st = parseStatus(value, true)
            if (st.approval) r.approvalStatus = st.approval
            if (st.submission) r.submissionStatus = st.submission
            r.rawStatus = r.rawStatus ? `${r.rawStatus} / ${value}` : value
            break
          }
        }
        return
      }
    }

    // 2) a context heading (project / phase / discipline)
    const dns = findDrawingNumbers(line)
    const st = parseStatus(line)
    if (!dns.length) {
      if (st.final) {
        flushKv()
        const r = emptyRow(src(i, line), 'final_approval')
        r.rawStatus = line.slice(0, 160)
        r.finalApprovalGranted = st.final === 'granted'
        r.approvalDate = findDates(line)[0]?.iso ?? null
        const pm = line.match(/(?:project|مشروع)\s*[:\-]?\s*["“«]?([^"”»,.;:|]{3,60})/i)
        if (pm && !ctx.project) r.projectName = cleanText(pm[1])
        out.push(finalizeRow(r, ctx, false))
        return
      }
      absorbContext(line, ctx)
      return
    }

    // 3) one line describing a drawing: number + (status | revision)
    const revM = line.match(/(?:\brev(?:ision)?\.?|\br(?=\d)|مراجعة|المراجعة|الإصدار)\s*(?:no\.?|رقم)?\s*[:#-]?\s*([A-Z]?\d{1,3}[A-Z]?|[A-Z])\b/i)
    if (!st.approval && !st.submission && !revM) {
      absorbContext(line, ctx)
      return
    }
    flushKv()
    const r = emptyRow(src(i, line))
    r.drawingNo = dns[0]
    r.revision = revM ? cleanRevision(revM[1]) : null
    r.approvalStatus = st.approval
    r.submissionStatus = st.submission
    r.phase = parsePhase(line)
    r.discipline = parseDiscipline(line)
    // dates: only assign when the wording around the date says which one it is
    const dates = findDates(line)
    for (const d of dates) {
      const before = fold(line.slice(Math.max(0, d.index - 40), d.index))
      if (/submit|transmit|sent|تسليم|تقديم|ارسال|قدم/.test(before)) r.submissionDate ??= d.iso
      else if (/approv|review|return|repl|respon|اعتماد|رد|مراجعه|موافق/.test(before)) r.approvalDate ??= d.iso
    }
    if (dates.length === 2 && !r.submissionDate && !r.approvalDate && st.approval && st.approval !== 'under_review') {
      r.submissionDate = dates[0].iso
      r.approvalDate = dates[1].iso
    }
    // title: what remains once the recognised tokens are removed
    let rest = line.replace(dns[0], ' ')
    if (revM) rest = rest.replace(revM[0], ' ')
    for (const d of dates) rest = rest.replace(d.raw, ' ')
    rest = rest
      .split(/\s\|\s|\s[-–]\s/)
      .map((p) => p.trim())
      .filter((p) => p && !parseStatus(p).approval && !parseStatus(p).submission && !parsePhase(p) && !/^[\d\s./-]+$/.test(p))
      .sort((a, b) => b.length - a.length)[0] ?? ''
    rest = rest.replace(/^(drawing|dwg|title|مخطط|اللوحة)\s*[:\-]?\s*/i, '').trim()
    if (rest.length >= 3 && /[A-Za-z\u0600-\u06FF]{3}/.test(rest)) r.drawingTitle = rest.slice(0, 120)
    r.rawStatus = st.approval || st.submission ? line.slice(0, 160) : null
    out.push(finalizeRow(r, ctx, false))
  })
  flushKv()
}

// ------------------------------------------------------------------ entry
export function interpret(parsed: ParsedFile): ExtractionResult {
  const rows: ExtractedRow[] = []
  const warnings = [...parsed.warnings]

  // file-level context: a single project/phase stated anywhere in the file applies to all of it
  const projects = new Set<string>()
  for (const u of parsed.units) {
    const lines = u.kind === 'text' ? u.lines : u.rows.slice(0, 15).map((r) => r.map(cellText).filter(Boolean).join(': '))
    for (const l of [...u.context, ...lines]) {
      const p = projectFromLine(l)
      if (p) projects.add(p)
    }
  }
  const ctx: Ctx = { project: projects.size === 1 ? [...projects][0] : null, phase: null, discipline: null, submissionDate: null }

  let tables = 0
  let textLines = 0
  let ocr = 0
  for (const u of parsed.units) {
    if (u.method === 'ocr') ocr++
    if (u.kind === 'table') {
      tables++
      interpretTable(u, parsed.fileName, ctx, rows, warnings, (t) => {
        textLines += t.lines.length
        interpretText(t, parsed.fileName, { ...ctx }, rows)
      })
    } else {
      textLines += u.lines.length
      interpretText(u, parsed.fileName, ctx, rows)
    }
  }

  const missingProject = rows.filter((r) => !r.projectName).length
  if (missingProject) warnings.push(`${missingProject} سجل بدون اسم مشروع — يمكنك تحديده من شاشة المراجعة.`)
  const missingNo = rows.filter((r) => r.kind !== 'final_approval' && !r.drawingNo).length
  if (missingNo) warnings.push(`${missingNo} سجل بدون رقم مخطط — سيُعرَّف المخطط بعنوانه.`)
  if (!rows.length) warnings.push('لم يُعثر على بيانات تسليمات قابلة للتعرف في هذا الملف.')

  const parts = [`${tables} جدول`, `${textLines} سطر نص`]
  if (ocr) parts.push(`${ocr} مقطع مقروء بـ OCR`)
  return { fileName: parsed.fileName, rows, warnings, summary: parts.join('، ') }
}

export type { ExtractionMethod }
