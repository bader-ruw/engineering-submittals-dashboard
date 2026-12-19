/**
 * File readers: turn each supported format into tables and text units. Everything runs in the
 * browser; files are never uploaded anywhere.
 */
import { buildLines, linesToUnits } from './grid'
import type { CellValue, ParsedFile, ProgressFn, TableUnit, TextUnit, Unit } from './model'
import { binarize, imageToCanvas, ocrImage } from './ocr'

export type FileKind = 'excel' | 'csv' | 'word' | 'powerpoint' | 'pdf' | 'image' | 'unsupported'

export function detectKind(file: File): FileKind {
  const name = file.name.toLowerCase()
  if (/\.(xlsx|xlsm)$/.test(name)) return 'excel'
  if (/\.(csv|tsv|txt)$/.test(name)) return 'csv'
  if (/\.docx$/.test(name)) return 'word'
  if (/\.pptx$/.test(name)) return 'powerpoint'
  if (/\.pdf$/.test(name)) return 'pdf'
  if (/\.(png|jpe?g|webp|bmp|gif|tiff?)$/.test(name) || file.type.startsWith('image/')) return 'image'
  return 'unsupported'
}

export const ACCEPT = '.xlsx,.xlsm,.csv,.tsv,.txt,.docx,.pptx,.pdf,.png,.jpg,.jpeg,.webp,.bmp,.gif'

export async function readFile(file: File, onProgress: ProgressFn = () => {}): Promise<ParsedFile> {
  const kind = detectKind(file)
  const warnings: string[] = []
  let units: Unit[] = []
  switch (kind) {
    case 'excel':
      units = await readExcel(file, onProgress)
      break
    case 'csv':
      units = await readCsv(file)
      break
    case 'word':
      units = await readWord(file, onProgress, warnings)
      break
    case 'powerpoint':
      units = await readPowerPoint(file, onProgress, warnings)
      break
    case 'pdf':
      units = await readPdf(file, onProgress, warnings)
      break
    case 'image':
      units = await readImage(file, file.name, 'الصورة', onProgress)
      break
    default: {
      const ext = file.name.split('.').pop()?.toLowerCase()
      const hint = ext === 'xls' || ext === 'doc' || ext === 'ppt' ? ` احفظ الملف بصيغة ${ext}x الحديثة ثم ارفعه مجددًا.` : ''
      throw new Error(`صيغة الملف غير مدعومة (${ext ?? '؟'}).${hint}`)
    }
  }
  return { fileName: file.name, units, warnings }
}

// ------------------------------------------------------------------ Excel
function excelCellValue(v: unknown): CellValue {
  if (v === null || v === undefined) return null
  if (v instanceof Date || typeof v === 'number' || typeof v === 'string' || typeof v === 'boolean') return v
  if (typeof v === 'object') {
    const o = v as Record<string, unknown>
    if ('result' in o) return excelCellValue(o.result)
    if (Array.isArray(o.richText)) return (o.richText as { text: string }[]).map((r) => r.text).join('')
    if ('text' in o) return excelCellValue(o.text)
    if ('error' in o) return null
  }
  return String(v)
}

async function readExcel(file: File, onProgress: ProgressFn): Promise<Unit[]> {
  onProgress('قراءة ملف Excel…')
  const ExcelJS = (await import('exceljs')).default
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(await file.arrayBuffer())
  const units: Unit[] = []
  wb.eachSheet((ws) => {
    if (ws.state && ws.state !== 'visible') return
    const rows: CellValue[][] = []
    const labels: string[] = []
    ws.eachRow({ includeEmpty: false }, (row, rowNumber) => {
      const vals: CellValue[] = []
      for (let c = 1; c <= Math.max(row.cellCount, ws.columnCount); c++) vals.push(excelCellValue(row.getCell(c).value))
      rows.push(vals)
      labels.push(`صف ${rowNumber}`)
    })
    if (rows.length) units.push({ kind: 'table', location: `ورقة: ${ws.name}`, method: 'table', rows, rowLabels: labels, context: [ws.name] })
  })
  return units
}

// ------------------------------------------------------------------ CSV
async function decodeText(file: File): Promise<string> {
  const buf = await file.arrayBuffer()
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buf).replace(/^\uFEFF/, '')
  } catch {
    // Arabic files saved by older Excel versions
    return new TextDecoder('windows-1256').decode(buf)
  }
}

async function readCsv(file: File): Promise<Unit[]> {
  const Papa = (await import('papaparse')).default
  const text = await decodeText(file)
  const res = Papa.parse<string[]>(text, { skipEmptyLines: false })
  const rows = (res.data as string[][]).map((r) => r.map((c) => (c === '' ? null : c)))
  return [{ kind: 'table', location: 'ملف CSV', method: 'table', rows, rowLabels: rows.map((_, i) => `صف ${i + 1}`), context: [file.name.replace(/\.[^.]+$/, '')] }]
}

// ------------------------------------------------------------------ Word
async function readWord(file: File, onProgress: ProgressFn, warnings: string[]): Promise<Unit[]> {
  onProgress('قراءة مستند Word…')
  const mammoth = (await import('mammoth/mammoth.browser.js')).default
  const { value: html } = await mammoth.convertToHtml({ arrayBuffer: await file.arrayBuffer() })
  const doc = new DOMParser().parseFromString(`<div id="root">${html}</div>`, 'text/html')
  const root = doc.getElementById('root')!
  const units: Unit[] = []
  let text: string[] = []
  let tableNo = 0
  const flush = () => {
    if (text.length) units.push({ kind: 'text', location: 'نص المستند', method: 'text', lines: text, context: [] })
    text = []
  }
  const images: string[] = []
  for (const el of Array.from(root.children)) {
    if (el.tagName === 'TABLE') {
      tableNo++
      const context = text.slice(-4)
      flush()
      const rows: CellValue[][] = []
      for (const tr of Array.from(el.querySelectorAll('tr'))) {
        if (tr.closest('table') !== el) continue
        rows.push(Array.from(tr.children).map((td) => (td.textContent ?? '').trim() || null))
      }
      units.push({ kind: 'table', location: `جدول ${tableNo}`, method: 'table', rows, context } as TableUnit)
    } else {
      const lines = el.tagName === 'UL' || el.tagName === 'OL' ? Array.from(el.querySelectorAll('li')).map((li) => li.textContent ?? '') : [el.textContent ?? '']
      text.push(...lines.map((l) => l.trim()).filter(Boolean))
    }
    el.querySelectorAll('img').forEach((img) => images.push(img.getAttribute('src') ?? ''))
  }
  flush()
  const embedded = images.filter((s) => s.startsWith('data:image'))
  for (let i = 0; i < embedded.length; i++) {
    const blob = await (await fetch(embedded[i])).blob()
    units.push(...(await readImage(blob, file.name, `صورة ${i + 1} داخل المستند`, onProgress)))
  }
  if (embedded.length) warnings.push(`تمت قراءة ${embedded.length} صورة داخل المستند باستخدام OCR.`)
  return units
}

// ------------------------------------------------------------------ PowerPoint
function xmlText(el: Element): string {
  return Array.from(el.getElementsByTagName('a:p'))
    .map((p) => Array.from(p.getElementsByTagName('a:t')).map((t) => t.textContent ?? '').join(''))
    .join(' ')
    .trim()
}

async function readPowerPoint(file: File, onProgress: ProgressFn, warnings: string[]): Promise<Unit[]> {
  onProgress('قراءة عرض PowerPoint…')
  const JSZip = (await import('jszip')).default
  const zip = await JSZip.loadAsync(await file.arrayBuffer())
  const slideFiles = Object.keys(zip.files)
    .filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n))
    .sort((a, b) => +a.match(/(\d+)\.xml/)![1] - +b.match(/(\d+)\.xml/)![1])
  const units: Unit[] = []
  let ocrCount = 0
  for (const sf of slideFiles) {
    const n = +sf.match(/(\d+)\.xml/)![1]
    const xml = new DOMParser().parseFromString(await zip.file(sf)!.async('text'), 'application/xml')
    const loc = `شريحة ${n}`
    const lines: string[] = []
    for (const sp of Array.from(xml.getElementsByTagName('p:sp'))) {
      for (const p of Array.from(sp.getElementsByTagName('a:p'))) {
        const t = Array.from(p.getElementsByTagName('a:t')).map((x) => x.textContent ?? '').join('').trim()
        if (t) lines.push(t)
      }
    }
    const tables = Array.from(xml.getElementsByTagName('a:tbl'))
    tables.forEach((tbl, k) => {
      const rows: CellValue[][] = Array.from(tbl.getElementsByTagName('a:tr')).map((tr) => Array.from(tr.getElementsByTagName('a:tc')).map((tc) => xmlText(tc) || null))
      units.push({ kind: 'table', location: `${loc} — جدول ${k + 1}`, method: 'table', rows, context: lines.slice(0, 4) })
    })
    if (lines.length) units.push({ kind: 'text', location: loc, method: 'text', lines, context: [] } as TextUnit)

    // pictures on the slide (scanned registers, screenshots) → OCR
    const relsFile = zip.file(`ppt/slides/_rels/slide${n}.xml.rels`)
    if (relsFile) {
      const rels = new DOMParser().parseFromString(await relsFile.async('text'), 'application/xml')
      const targets = Array.from(rels.getElementsByTagName('Relationship'))
        .filter((r) => (r.getAttribute('Type') ?? '').endsWith('/image'))
        .map((r) => r.getAttribute('Target') ?? '')
        .filter((t) => /\.(png|jpe?g|bmp|gif)$/i.test(t))
      for (const t of targets) {
        const path = `ppt/${t.replace(/^\.\.\//, '')}`
        const f = zip.file(path)
        if (!f) continue
        const blob = new Blob([await f.async('arraybuffer')], { type: t.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg' })
        if (blob.size < 15000) continue // logos and icons
        ocrCount++
        units.push(...(await readImage(blob, file.name, `${loc} — صورة`, onProgress)))
      }
    }
  }
  if (ocrCount) warnings.push(`تمت قراءة ${ocrCount} صورة داخل العرض باستخدام OCR.`)
  return units
}

// ------------------------------------------------------------------ PDF
async function readPdf(file: File, onProgress: ProgressFn, warnings: string[]): Promise<Unit[]> {
  onProgress('قراءة ملف PDF…')
  const pdfjs = await import('pdfjs-dist')
  const root = new URL(import.meta.env.BASE_URL, window.location.href).href.replace(/\/$/, '')
  pdfjs.GlobalWorkerOptions.workerSrc = `${root}/pdfjs/pdf.worker.min.mjs`
  const task = pdfjs.getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    cMapUrl: `${root}/pdfjs/cmaps/`,
    cMapPacked: true,
    standardFontDataUrl: `${root}/pdfjs/standard_fonts/`,
    wasmUrl: `${root}/pdfjs/wasm/`,
    iccUrl: `${root}/pdfjs/iccs/`,
  })
  const pdf = await task.promise
  const units: Unit[] = []
  let ocrPages = 0
  for (let p = 1; p <= pdf.numPages; p++) {
    onProgress(`قراءة صفحة ${p} من ${pdf.numPages}…`, p / pdf.numPages)
    const page = await pdf.getPage(p)
    const viewport = page.getViewport({ scale: 1 })
    const tc = await page.getTextContent()
    const items = (tc.items as { str?: string; transform: number[]; width: number; height: number }[])
      .filter((i) => typeof i.str === 'string' && i.str.trim())
      .map((i) => {
        const h = Math.abs(i.height || Math.hypot(i.transform[2], i.transform[3])) || 10
        const x0 = i.transform[4]
        const yb = viewport.height - i.transform[5]
        return { text: i.str!, x0, x1: x0 + Math.abs(i.width), y0: yb - h, y1: yb }
      })
    const chars = items.reduce((s, i) => s + i.text.trim().length, 0)
    if (chars >= 25) {
      units.push(...linesToUnits(buildLines(items), `صفحة ${p}`, 'text'))
    } else {
      // scanned page → render and OCR
      ocrPages++
      // aim for ~2200 px across the page: enough detail for OCR without over-enlarging low-resolution scans
      const vp = page.getViewport({ scale: Math.min(4, Math.max(1.5, 2200 / viewport.width)) })
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(vp.width)
      canvas.height = Math.round(vp.height)
      const ctx = canvas.getContext('2d')!
      ctx.fillStyle = '#fff'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      await page.render({ canvas, canvasContext: ctx, viewport: vp }).promise
      binarize(canvas)
      const words = await ocrImage(canvas, onProgress)
      units.push(...linesToUnits(buildLines(words), `صفحة ${p} (OCR)`, 'ocr'))
    }
  }
  if (ocrPages) warnings.push(`${ocrPages} صفحة ممسوحة ضوئيًا قُرئت باستخدام OCR — راجع القيم بعناية.`)
  await task.destroy()
  return units
}

// ------------------------------------------------------------------ Images
async function readImage(blob: Blob, _fileName: string, location: string, onProgress: ProgressFn): Promise<Unit[]> {
  const canvas = await imageToCanvas(blob)
  const words = await ocrImage(canvas, onProgress)
  return linesToUnits(buildLines(words), `${location} (OCR)`, 'ocr')
}
