/**
 * Generates realistic, fictitious sample files in several formats (public/sample-data) used to
 * demonstrate and test the extraction pipeline. All names and numbers are invented.
 *
 *   node scripts/generate-sample-data.mjs
 */
import { mkdirSync, writeFileSync, createWriteStream, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import ExcelJS from 'exceljs'
import Papa from 'papaparse'
import { Document, Packer, Paragraph, Table, TableRow, TableCell, TextRun, AlignmentType, WidthType, HeadingLevel } from 'docx'
import PptxGenJS from 'pptxgenjs'
import PDFDocument from 'pdfkit'

const OUT = join(process.cwd(), 'public', 'sample-data')
const FIX = join(process.cwd(), 'tests', 'fixtures')
mkdirSync(OUT, { recursive: true })
mkdirSync(FIX, { recursive: true })

const SCHOOL = 'مدرسة الريادة الابتدائية'
const HC = 'Al-Noor Health Center'
const MSB = 'Municipal Services Building'
const CMW = 'مستودع الصيانة المركزي'

// ---------------------------------------------------------------- 01 Master drawing list (required drawings)
async function masterList() {
  const wb = new ExcelJS.Workbook()
  const hc = wb.addWorksheet('Health Center MDL')
  hc.addRow(['MASTER DRAWING LIST'])
  hc.addRow(['Project:', HC])
  hc.addRow([])
  hc.addRow(['S/N', 'Drawing No.', 'Drawing Title', 'Discipline', 'Phase'])
  const hcRows = [
    ['HC-AR-001', 'Site Plan', 'Architectural', 'Design'],
    ['HC-AR-002', 'Floor Plans', 'Architectural', 'Design'],
    ['HC-AR-003', 'Roof Plan', 'Architectural', 'Design'],
    ['HC-ST-101', 'Foundation Layout', 'Structural', 'Design'],
    ['HC-ME-201', 'HVAC Ducting', 'Mechanical', 'Shop Drawing'],
    ['HC-EL-301', 'Lighting Layout', 'Electrical', 'Shop Drawing'],
    ['HC-EL-302', 'Power Layout', 'Electrical', 'Shop Drawing'],
    ['HC-EL-303', 'Fire Alarm Layout', 'Electrical', 'Shop Drawing'],
    ['HC-PL-401', 'Plumbing Risers', 'Plumbing', 'Shop Drawing'],
    ['HC-FF-501', 'Fire Sprinkler Layout', 'Fire Fighting', 'Shop Drawing'],
    ['HC-AB-AR-001', 'As-Built Site Plan', 'Architectural', 'As-Built'],
    ['HC-AB-ST-101', 'As-Built Foundations', 'Structural', 'As-Built'],
    ['HC-AB-EL-301', 'As-Built Lighting', 'Electrical', 'As-Built'],
    ['HC-AB-ME-201', 'As-Built HVAC', 'Mechanical', 'As-Built'],
  ]
  hcRows.forEach((r, i) => hc.addRow([i + 1, ...r]))
  hc.getRow(4).font = { bold: true }
  hc.columns.forEach((c) => (c.width = 24))

  const sc = wb.addWorksheet('سجل مخططات المدرسة', { views: [{ rightToLeft: true }] })
  sc.addRow(['سجل المخططات المطلوبة'])
  sc.addRow(['اسم المشروع:', SCHOOL])
  sc.addRow([])
  sc.addRow(['م', 'رقم المخطط', 'اسم المخطط', 'التخصص', 'المرحلة'])
  const scRows = [
    ['RPS-AR-101', 'مسقط الدور الأرضي', 'معماري', 'مخططات التصميم'],
    ['RPS-AR-102', 'الواجهات', 'معماري', 'مخططات التصميم'],
    ['RPS-ST-201', 'مخطط الأساسات', 'إنشائي', 'مخططات التصميم'],
    ['RPS-ST-202', 'تسليح الأعمدة', 'إنشائي', 'مخططات التصميم'],
    ['RPS-EL-301', 'مخطط الإنارة', 'كهربائي', 'مخططات التصميم'],
    ['RPS-ME-401', 'مخطط التكييف', 'ميكانيكي', 'مخططات التصميم'],
    ['RPS-CV-601', 'الطرق الداخلية والأرصفة', 'مدني', 'مخططات التصميم'],
    ['RPS-SD-AR-110', 'تفاصيل الأبواب والنوافذ', 'معماري', 'المخططات التنفيذية'],
    ['RPS-SD-EL-310', 'لوحات التوزيع', 'كهربائي', 'المخططات التنفيذية'],
    ['RPS-SD-ME-410', 'مجاري الهواء', 'ميكانيكي', 'المخططات التنفيذية'],
    ['RPS-SD-PL-510', 'تمديدات المياه', 'صحي', 'المخططات التنفيذية'],
    ['RPS-SD-FF-610', 'شبكة الرشاشات', 'مكافحة الحريق', 'المخططات التنفيذية'],
  ]
  scRows.forEach((r, i) => sc.addRow([i + 1, ...r]))
  sc.columns.forEach((c) => (c.width = 26))
  await wb.xlsx.writeFile(join(OUT, '01-master-drawing-list.xlsx'))
}

// ---------------------------------------------------------------- 02 School submittal log (Arabic, revisions)
async function schoolLog() {
  const wb = new ExcelJS.Workbook()
  const header = ['م', 'رقم المخطط', 'اسم المخطط', 'التخصص', 'رقم المراجعة', 'حالة التسليم', 'حالة الاعتماد', 'تاريخ التسليم', 'تاريخ الاعتماد', 'ملاحظات']
  const d = (s) => (s ? new Date(`${s}T00:00:00Z`) : null)
  const sheets = {
    'مخططات التصميم': [
      ['RPS-AR-101', 'مسقط الدور الأرضي', 'معماري', '0', 'مقدم', 'مرفوض', '2025-01-05', '2025-01-19', 'مخالفة لاشتراطات الدفاع المدني'],
      ['RPS-AR-101', 'مسقط الدور الأرضي', 'معماري', '1', 'أعيد تقديمه', 'معتمد مع ملاحظات', '2025-02-02', '2025-02-15', ''],
      ['RPS-AR-101', 'مسقط الدور الأرضي', 'معماري', '2', 'أعيد تقديمه', 'معتمد', '2025-03-01', '2025-03-12', ''],
      ['RPS-AR-102', 'الواجهات', 'معماري', '0', 'مقدم', 'معتمد', '2025-01-05', '2025-01-22', ''],
      ['RPS-ST-201', 'مخطط الأساسات', 'إنشائي', '0', 'مقدم', 'يعدل ويعاد تقديمه', '2025-01-10', '2025-01-25', 'تعديل أبعاد القواعد'],
      ['RPS-ST-201', 'مخطط الأساسات', 'إنشائي', '1', 'أعيد تقديمه', 'قيد المراجعة', '2025-03-05', null, ''],
      ['RPS-ST-202', 'تسليح الأعمدة', 'إنشائي', '0', 'مقدم', 'معتمد', '2025-01-12', '2025-01-30', ''],
      ['RPS-EL-301', 'مخطط الإنارة', 'كهربائي', '0', 'مقدم', 'معتمد مع ملاحظات', '2025-02-10', '2025-02-24', ''],
      ['RPS-ME-401', 'مخطط التكييف', 'ميكانيكي', '0', 'مقدم', 'مرفوض', '2025-02-12', '2025-02-28', 'الأحمال الحرارية غير صحيحة'],
    ],
    'المخططات التنفيذية': [
      ['RPS-SD-AR-110', 'تفاصيل الأبواب والنوافذ', 'معماري', 'A', 'مقدم', 'معتمد', '2025-04-02', '2025-04-16', ''],
      ['RPS-SD-EL-310', 'لوحات التوزيع', 'كهربائي', 'A', 'مقدم', 'قيد المراجعة', '2025-05-20', null, ''],
      ['RPS-SD-ME-410', 'مجاري الهواء', 'ميكانيكي', 'A', 'مقدم', 'مرفوض', '2025-04-10', '2025-04-25', ''],
      ['RPS-SD-ME-410', 'مجاري الهواء', 'ميكانيكي', 'B', 'أعيد تقديمه', 'معتمد', '2025-05-05', '2025-05-18', ''],
      ['RPS-SD-PL-510', 'تمديدات المياه', 'صحي', 'A', null, null, null, null, 'لا توجد بيانات حالة في السجل'],
    ],
  }
  for (const [name, rows] of Object.entries(sheets)) {
    const ws = wb.addWorksheet(name, { views: [{ rightToLeft: true }] })
    ws.addRow([`سجل تسليمات ${name}`]).font = { bold: true, size: 14 }
    ws.addRow(['اسم المشروع:', SCHOOL])
    ws.addRow(['الاستشاري:', 'مكتب الإتقان للاستشارات الهندسية'])
    ws.addRow([])
    ws.addRow(header).font = { bold: true }
    rows.forEach((r, i) => {
      const row = ws.addRow([i + 1, r[0], r[1], r[2], r[3], r[4], r[5], d(r[6]), d(r[7]), r[8]])
      row.getCell(8).numFmt = 'dd/mm/yyyy'
      row.getCell(9).numFmt = 'dd/mm/yyyy'
    })
    ws.columns.forEach((c) => (c.width = 20))
  }
  await wb.xlsx.writeFile(join(OUT, '02-riyada-school-submittal-log.xlsx'))
}

// ---------------------------------------------------------------- 03 Health center consultant review (CSV, codes A–D)
function healthCsv() {
  const rows = [
    ['Project', 'Drawing No.', 'Drawing Title', 'Discipline', 'Submittal Type', 'Rev', 'Action Code', 'Date Submitted', 'Date Returned', 'Remarks'],
    [HC, 'HC-AR-001', 'Site Plan', 'Architectural', 'Design Drawing', '0', 'A', '01/02/2025', '14/02/2025', ''],
    [HC, 'HC-AR-002', 'Floor Plans', 'Architectural', 'Design Drawing', '0', 'C', '01/02/2025', '16/02/2025', 'Update room data sheets'],
    [HC, 'HC-AR-002', 'Floor Plans', 'Architectural', 'Design Drawing', '1', 'B', '03/03/2025', '17/03/2025', 'Minor comments'],
    [HC, 'HC-ST-101', 'Foundation Layout', 'Structural', 'Design Drawing', '0', 'A', '05/02/2025', '20/02/2025', ''],
    [HC, 'HC-ME-201', 'HVAC Ducting', 'Mechanical', 'Shop Drawing', '0', 'D', '10/03/2025', '24/03/2025', 'Not compliant with specs'],
    [HC, 'HC-ME-201', 'HVAC Ducting', 'Mechanical', 'Shop Drawing', '1', 'C', '07/04/2025', '21/04/2025', ''],
    [HC, 'HC-ME-201', 'HVAC Ducting', 'Mechanical', 'Shop Drawing', '2', 'Under Review', '12/05/2025', '', ''],
    [HC, 'HC-EL-301', 'Lighting Layout', 'Electrical', 'Shop Drawing', '0', 'A', '15/03/2025', '29/03/2025', ''],
    [HC, 'HC-PL-401', 'Plumbing Risers', 'Plumbing', 'Shop Drawing', '0', 'B', '18/03/2025', '01/04/2025', ''],
    [HC, 'HC-FF-501', 'Fire Sprinkler Layout', 'Fire Fighting', 'Shop Drawing', '0', 'D', '20/03/2025', '05/04/2025', 'Hydraulic calc missing'],
  ]
  writeFileSync(join(OUT, '03-health-center-consultant-review.csv'), '\uFEFF' + Papa.unparse(rows))
}

// ---------------------------------------------------------------- 04 Transmittal (Word)
async function transmittal() {
  const cell = (t, bold = false) => new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: t, bold })] })] })
  const rows = [
    ['Drawing No.', 'Drawing Title', 'Rev.', 'Status'],
    ['HC-EL-302', 'Power Layout', '0', 'Submitted for review'],
    ['HC-EL-301', 'Lighting Layout', '1', 'Submitted for review'],
  ]
  const doc = new Document({
    sections: [
      {
        children: [
          new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun('DRAWING TRANSMITTAL')] }),
          new Paragraph('Transmittal No: TR-045'),
          new Paragraph(`Project: ${HC}`),
          new Paragraph('From: Contractor — Al-Bina Contracting Co.'),
          new Paragraph('To: Consultant — Al-Itqan Engineering Consultants'),
          new Paragraph('Date: 10/04/2025'),
          new Paragraph('Submittal Type: Shop Drawings'),
          new Paragraph('We are transmitting the following drawings for your review and approval:'),
          new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: rows.map((r, i) => new TableRow({ children: r.map((t) => cell(t, i === 0)) })) }),
          new Paragraph(''),
          new Paragraph('Please return the reviewed drawings within 14 days.'),
        ],
      },
    ],
  })
  writeFileSync(join(OUT, '04-transmittal-TR-045.docx'), await Packer.toBuffer(doc))
}

// ---------------------------------------------------------------- 05 Monthly progress report (PowerPoint)
async function progressPptx() {
  const pptx = new PptxGenJS()
  pptx.layout = 'LAYOUT_WIDE'
  const s1 = pptx.addSlide()
  s1.addText('Monthly Progress Report — June 2025', { x: 0.5, y: 0.6, w: 12, h: 1, fontSize: 30, bold: true, color: '0F4C45' })
  s1.addText(`Project: ${MSB}`, { x: 0.5, y: 1.8, w: 12, h: 0.6, fontSize: 20 })
  s1.addText('Prepared by the Project Management Office', { x: 0.5, y: 2.5, w: 12, h: 0.5, fontSize: 14, color: '666666' })

  const s2 = pptx.addSlide()
  s2.addText('Shop Drawings Status', { x: 0.5, y: 0.3, w: 12, h: 0.7, fontSize: 24, bold: true })
  const head = ['Drawing No.', 'Title', 'Discipline', 'Rev', 'Status', 'Submission Date'].map((t) => ({ text: t, options: { bold: true, fill: { color: 'E7EFED' } } }))
  s2.addTable(
    [
      head,
      ['MSB-SD-AR-01', 'Facade Details', 'Architectural', '1', 'Approved', '2025-05-02'],
      ['MSB-SD-ST-02', 'Rebar Details', 'Structural', '0', 'Under Review', '2025-06-10'],
      ['MSB-SD-EL-03', 'Low Current Systems', 'Electrical', '2', 'Revise & Resubmit', '2025-06-01'],
    ],
    { x: 0.5, y: 1.2, w: 12.3, fontSize: 14, border: { type: 'solid', color: 'C9D1CE', pt: 1 } },
  )
  const s3 = pptx.addSlide()
  s3.addText('Project Close-out', { x: 0.5, y: 0.3, w: 12, h: 0.7, fontSize: 24, bold: true })
  s3.addText('Final Approval: Pending — awaiting submission of As-Built drawings', { x: 0.5, y: 1.4, w: 12, h: 0.6, fontSize: 18 })
  await pptx.writeFile({ fileName: join(OUT, '05-monthly-progress-report.pptx') })
}

// ---------------------------------------------------------------- 06 Review sheet (text PDF)
function reviewPdf() {
  return new Promise((resolve) => {
    const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 40 })
    const stream = createWriteStream(join(OUT, '06-municipal-building-review-sheet.pdf'))
    doc.pipe(stream)
    doc.fontSize(18).text('CONSULTANT REVIEW SHEET', { align: 'left' })
    doc.moveDown(0.4).fontSize(11).text(`Project: ${MSB}`)
    doc.text('Consultant: Al-Itqan Engineering Consultants')
    doc.moveDown(1)
    const cols = [40, 140, 290, 390, 470, 510, 640, 720]
    const headers = ['Drawing No.', 'Drawing Title', 'Discipline', 'Stage', 'Rev', 'Status', 'Submitted', 'Returned']
    const data = [
      ['MSB-AR-101', 'Ground Floor Plan', 'Architectural', 'Design', '1', 'Approved', '2025-01-15', '2025-01-30'],
      ['MSB-ST-201', 'Foundation Plan', 'Structural', 'Design', '0', 'Approved as Noted', '2025-01-20', '2025-02-04'],
      ['MSB-EL-301', 'Single Line Diagram', 'Electrical', 'Design', '0', 'Rejected', '2025-02-01', '2025-02-16'],
      ['MSB-SD-AR-01', 'Facade Details', 'Architectural', 'Shop', '0', 'Revise & Resubmit', '2025-04-01', '2025-04-15'],
    ]
    let y = doc.y
    doc.fontSize(9).font('Helvetica-Bold')
    headers.forEach((h, i) => doc.text(h, cols[i], y, { lineBreak: false }))
    doc.font('Helvetica')
    y += 22
    for (const r of data) {
      r.forEach((t, i) => doc.text(t, cols[i], y, { lineBreak: false }))
      y += 20
    }
    doc.text('Reviewed by: Eng. Consultant Reviewer', 40, y + 30)
    doc.end()
    stream.on('finish', resolve)
  })
}

// ---------------------------------------------------------------- 07 Scanned register (PNG via headless browser) + scanned PDF fixture
async function scannedImage() {
  let chromium
  try {
    ;({ chromium } = createRequire(import.meta.url)('playwright'))
  } catch {
    console.warn('playwright is not installed — skipping the scanned image samples (07 and tests/fixtures).')
    return
  }
  const browser = await chromium.launch()
  const page = await browser.newPage({ viewport: { width: 1100, height: 520 }, deviceScaleFactor: 1 })
  const rows = [
    ['HC-AB-AR-001', 'As-Built Site Plan', 'Architectural', '0', 'Approved', '05/10/2025'],
    ['HC-AB-ST-101', 'As-Built Foundations', 'Structural', '0', 'Under Review', '12/10/2025'],
    ['HC-AB-EL-301', 'As-Built Lighting', 'Electrical', '1', 'Rejected', '15/10/2025'],
  ]
  await page.setContent(`<html><body style="margin:0;background:#f7f5ef;font-family:Arial,Helvetica,sans-serif;color:#222">
    <div style="padding:36px 40px;transform:rotate(-0.4deg)">
      <div style="font-size:26px;font-weight:bold">AS-BUILT DRAWINGS REGISTER</div>
      <div style="font-size:19px;margin:8px 0 22px">Project: ${HC}</div>
      <table style="border-collapse:collapse;font-size:18px">
        <tr>${['Drawing No.', 'Title', 'Discipline', 'Rev', 'Status', 'Date Submitted'].map((h) => `<th style="border:1px solid #444;padding:8px 14px;text-align:left">${h}</th>`).join('')}</tr>
        ${rows.map((r) => `<tr>${r.map((c) => `<td style="border:1px solid #444;padding:8px 14px">${c}</td>`).join('')}</tr>`).join('')}
      </table>
    </div></body></html>`)
  const png = await page.screenshot({ type: 'png' })
  writeFileSync(join(OUT, '07-scanned-asbuilt-register.png'), png)

  // a scanned PDF (image only, no text layer) — used by the end-to-end test of the PDF OCR path
  await page.setContent(`<html><body style="margin:0;background:#fff;font-family:Arial,sans-serif">
    <div style="padding:40px"><div style="font-size:26px;font-weight:bold">REVIEW STATUS</div>
    <div style="font-size:20px;margin:8px 0 20px">Project: Test Scan Project</div>
    <table style="border-collapse:collapse;font-size:20px">
      <tr>${['Drawing No.', 'Title', 'Rev', 'Status'].map((h) => `<th style="border:1px solid #333;padding:8px 16px;text-align:left">${h}</th>`).join('')}</tr>
      <tr><td style="border:1px solid #333;padding:8px 16px">TSP-AR-001</td><td style="border:1px solid #333;padding:8px 16px">Entrance Lobby</td><td style="border:1px solid #333;padding:8px 16px">2</td><td style="border:1px solid #333;padding:8px 16px">Approved</td></tr>
      <tr><td style="border:1px solid #333;padding:8px 16px">TSP-ST-002</td><td style="border:1px solid #333;padding:8px 16px">Roof Slab</td><td style="border:1px solid #333;padding:8px 16px">0</td><td style="border:1px solid #333;padding:8px 16px">Rejected</td></tr>
    </table></div></body></html>`)
  const scan = await page.screenshot({ type: 'png' })
  await browser.close()
  writeFileSync(join(FIX, 'scan.png'), scan)
  await new Promise((resolve) => {
    const doc = new PDFDocument({ size: [1100, 520], margin: 0 })
    const s = createWriteStream(join(FIX, 'scanned-page.pdf'))
    doc.pipe(s)
    doc.image(readFileSync(join(FIX, 'scan.png')), 0, 0, { width: 1100 })
    doc.end()
    s.on('finish', resolve)
  })
}

// ---------------------------------------------------------------- 08 Final approval letter (Word, Arabic)
async function finalLetter() {
  const rtl = (text, opts = {}) => new Paragraph({ bidirectional: true, alignment: AlignmentType.RIGHT, ...opts, children: [new TextRun({ text, rightToLeft: true, bold: opts.bold })] })
  const cell = (t, bold = false) => new TableCell({ children: [rtl(t, { bold })] })
  const rows = [
    ['رقم المخطط', 'اسم المخطط', 'التخصص', 'المرحلة', 'المراجعة', 'حالة الاعتماد', 'تاريخ الاعتماد'],
    ['CMW-AB-AR-01', 'الموقع العام كما نفذ', 'معماري', 'كما نفذ', '2', 'معتمد', '28/10/2025'],
    ['CMW-AB-ST-02', 'الهيكل الإنشائي كما نفذ', 'إنشائي', 'كما نفذ', '1', 'معتمد', '02/11/2025'],
    ['CMW-AB-ME-03', 'أنظمة التكييف كما نفذ', 'ميكانيكي', 'كما نفذ', '1', 'معتمد', '05/11/2025'],
  ]
  const doc = new Document({
    sections: [
      {
        properties: {},
        children: [
          rtl('الموضوع: الاعتماد النهائي لمشروع مستودع الصيانة المركزي', { bold: true }),
          rtl(`المشروع: ${CMW}`),
          rtl('السادة / إدارة المشاريع المحترمين'),
          rtl('السلام عليكم ورحمة الله وبركاته،'),
          rtl('نفيدكم بأنه تمت مراجعة واعتماد جميع مخططات كما نفذ للمشروع وفق الجدول التالي:'),
          new Table({ visuallyRightToLeft: true, width: { size: 100, type: WidthType.PERCENTAGE }, rows: rows.map((r, i) => new TableRow({ children: r.map((t) => cell(t, i === 0)) })) }),
          rtl(''),
          rtl('وبناءً عليه، تم منح الاعتماد النهائي للمشروع بتاريخ 20/11/2025.'),
          rtl('وتقبلوا تحياتنا،'),
          rtl('الاستشاري المشرف'),
        ],
      },
    ],
  })
  writeFileSync(join(OUT, '08-final-approval-letter.docx'), await Packer.toBuffer(doc))
}

await masterList()
await schoolLog()
healthCsv()
await transmittal()
await progressPptx()
await reviewPdf()
await scannedImage()
await finalLetter()
console.log('Sample files written to', OUT)
