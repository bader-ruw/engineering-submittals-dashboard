/**
 * End-to-end test: runs the production build in a real browser and checks the whole flow with the
 * sample files — extraction of every format (incl. OCR), review, commit, KPIs, filters, search,
 * revision history, exports, duplicate protection, persistence, deletion, and that the page never
 * contacts an external host.
 *
 *   npm run build && npm run test:e2e
 *
 * Needs Playwright with Chromium (`npm i -D playwright && npx playwright install chromium`
 * if it is not already available on the machine).
 */
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import ExcelJS from 'exceljs'

const require = createRequire(import.meta.url)
const { chromium } = require('playwright')

const PORT = 4179
const BASE = `http://localhost:${PORT}/`
const SHOTS = process.env.SCREENSHOTS_DIR
const results = []
let failures = 0

function check(name, cond, detail = '') {
  results.push(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`)
  if (!cond) failures++
}

const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', String(PORT), '--strictPort'], { stdio: 'pipe' })
await new Promise((resolve, reject) => {
  const t = setTimeout(() => reject(new Error('preview server did not start')), 20000)
  server.stdout.on('data', (d) => d.toString().includes('localhost') && (clearTimeout(t), resolve()))
})

const browser = await chromium.launch()
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true, locale: 'ar' })
const page = await context.newPage()
const external = []
const errors = []
page.on('request', (r) => {
  const u = r.url()
  if (!u.startsWith(BASE) && !u.startsWith('data:') && !u.startsWith('blob:')) external.push(u)
})
page.on('pageerror', (e) => errors.push(e.message))
// Tesseract prints informational lines such as "Estimating resolution as 300" to stderr; they are not errors
page.on('console', (m) => m.type() === 'error' && !/^Estimating resolution/.test(m.text()) && errors.push(m.text()))

const kpi = async (id) => (await page.locator(`[data-kpi="${id}"]`).innerText()).trim()
const waitJobs = (n) =>
  page.waitForFunction((n) => {
    const jobs = [...document.querySelectorAll('[data-testid=job]')]
    return jobs.length >= n && jobs.every((j) => ['review', 'error', 'committed'].includes(j.dataset.status))
  }, n, { timeout: 300000 })

try {
  // ------------------------------------------------------------ extraction of all sample formats
  await page.goto(`${BASE}#/upload`)
  await page.getByRole('button', { name: 'تجربة بملفات العينة' }).click()
  await waitJobs(8)
  const expected = {
    '01-master-drawing-list.xlsx': 26,
    '02-riyada-school-submittal-log.xlsx': 14,
    '03-health-center-consultant-review.csv': 10,
    '04-transmittal-TR-045.docx': 2,
    '05-monthly-progress-report.pptx': 4,
    '06-municipal-building-review-sheet.pdf': 4,
    '07-scanned-asbuilt-register.png': 3,
    '08-final-approval-letter.docx': 4,
  }
  for (const [file, n] of Object.entries(expected)) {
    const job = page.locator(`[data-testid=job][data-file="${file}"]`)
    const status = await job.getAttribute('data-status')
    const count = status === 'review' ? parseInt(await job.locator('[data-testid=row-count]').innerText()) : -1
    check(`extract ${file}`, count === n, `expected ${n} records, got ${count} (${status})`)
  }
  if (SHOTS) await page.screenshot({ path: join(SHOTS, 'upload-review.png'), fullPage: false })

  // ------------------------------------------------------------ re-classification that contradicts the content is warned
  const job03 = page.locator('[data-testid=job][data-file="03-health-center-consultant-review.csv"]')
  const kindsOf = (job) => job.locator('[data-testid=review-table] select[aria-label=kind]').evaluateAll((s) => s.map((x) => x.value).join(','))
  const kinds03 = await kindsOf(job03)
  let dialogText = ''
  page.once('dialog', (d) => { dialogText = d.message(); d.dismiss() })
  await job03.getByLabel('نوع بيانات الملف').selectOption('required')
  await page.waitForTimeout(200)
  check('conflicting file type → warning', dialogText.includes('يتعارض مع محتوى الملف'), dialogText.slice(0, 120))
  check('cancelled change keeps detected kinds', (await kindsOf(job03)) === kinds03 && (await job03.getByLabel('نوع بيانات الملف').inputValue()) === '')
  const job01 = page.locator('[data-testid=job][data-file="01-master-drawing-list.xlsx"]')
  check('MDL detected from explicit title', (await kindsOf(job01)).split(',').every((k) => k === 'required'), await kindsOf(job01))

  // ------------------------------------------------------------ commit all
  await page.getByRole('button', { name: /اعتماد جميع الملفات المراجَعة/ }).click()
  await page.waitForFunction(() => [...document.querySelectorAll('[data-testid=job]')].every((j) => j.dataset.status === 'committed'), null, { timeout: 30000 })
  check('commit all files', true)

  // ------------------------------------------------------------ dashboard KPIs
  await page.getByRole('button', { name: 'لوحة المؤشرات', exact: true }).click()
  await page.locator('[data-kpi=rate]').waitFor()
  const k = { submitted: await kpi('submitted'), approved: await kpi('approved'), under_review: await kpi('under_review'), revise: await kpi('revise'), rejected: await kpi('rejected'), not_submitted: await kpi('not_submitted'), rate: await kpi('rate') }
  const want = { submitted: '30', approved: '13', under_review: '7', revise: '5', rejected: '4', not_submitted: '5', rate: '43.3%' }
  for (const key of Object.keys(want)) check(`KPI ${key}`, k[key] === want[key], `expected ${want[key]}, got ${k[key]}`)
  const finals = await page.locator('[data-testid=finals]').innerText()
  check('final approval granted (explicit letter)', /مستودع الصيانة المركزي[\s\S]*معتمد نهائيًا/.test(finals))
  check('final approval pending (explicit statement)', /Municipal Services Building[\s\S]*غير معتمد نهائيًا بعد/.test(finals))
  check('no final approval without explicit statement', /مدرسة الريادة الابتدائية[\s\S]*لا توجد حالة اعتماد نهائي صريحة/.test(finals))
  check('unknown status flagged, not assumed', (await page.getByText('مخطط بدون حالة تسليم أو اعتماد').count()) === 1)
  if (SHOTS) await page.screenshot({ path: join(SHOTS, 'dashboard.png'), fullPage: true })

  // ------------------------------------------------------------ filters
  await page.getByLabel('المشروع', { exact: true }).selectOption({ label: 'مدرسة الريادة الابتدائية' })
  check('filter project → submitted', (await kpi('submitted')) === '10', await kpi('submitted'))
  check('filter project → rate', (await kpi('rate')) === '50.0%', await kpi('rate'))
  await page.getByLabel('المرحلة', { exact: true }).selectOption('shop')
  check('filter project+phase', (await kpi('approved')) === '2' && (await kpi('not_submitted')) === '1', `${await kpi('approved')} / ${await kpi('not_submitted')}`)
  await page.getByRole('button', { name: 'إعادة الضبط' }).click()
  await page.getByLabel('التخصص الهندسي', { exact: true }).selectOption('electrical')
  check('filter discipline', (await kpi('submitted')) === '7', await kpi('submitted'))
  await page.getByRole('button', { name: 'إعادة الضبط' }).click()
  await page.getByLabel('المشروع', { exact: true }).selectOption({ label: 'Municipal Services Building' })
  check('no MDL for project → «لم تُقدَّم» hidden', (await page.locator('[data-kpi=not_submitted]').count()) === 0 && (await page.locator('[data-kpi=submitted]').count()) === 1)
  check('no MDL for project → status filter has no «لم تُقدَّم»', (await page.getByLabel('حالة الاعتماد', { exact: true }).locator('option[value=not_submitted]').count()) === 0)
  await page.getByRole('button', { name: 'إعادة الضبط' }).click()

  // ------------------------------------------------------------ register: search, history, status filter
  await page.getByRole('button', { name: 'سجل التسليمات', exact: true }).click()
  const count = async () => parseInt(await page.getByTestId('register-count').innerText())
  check('register shows each drawing once', (await count()) === 35, String(await count()))
  await page.getByLabel('بحث').fill('RPS-AR-101')
  check('search', (await count()) === 1)
  await page.locator('tbody tr').first().click()
  const histText = await page.locator('main table').first().innerText()
  check('revision history (3 revisions, latest = 2)', /الأحدث/.test(histText) && (histText.match(/مخططات التصميم — صف/g) || []).length === 3, histText.slice(0, 200))
  check('source kept', histText.includes('02-riyada-school-submittal-log.xlsx'))
  if (SHOTS) await page.screenshot({ path: join(SHOTS, 'register.png'), fullPage: false })
  await page.getByLabel('بحث').fill('')
  await page.getByLabel('حالة الاعتماد', { exact: true }).selectOption('rejected')
  check('status filter', (await count()) === 4, String(await count()))
  await page.getByRole('button', { name: 'إعادة الضبط' }).click()

  // ------------------------------------------------------------ exports
  mkdirSync('test-results', { recursive: true })
  let [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'تصدير Excel' }).click()])
  const xlsxPath = join('test-results', dl.suggestedFilename())
  await dl.saveAs(xlsxPath)
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.readFile(xlsxPath)
  const names = wb.worksheets.map((w) => w.name)
  check('Excel export sheets', names.join(',') === 'ملخص الحالة,السجل التفصيلي,سجل المراجعات والمصادر', names.join(','))
  check('Excel register rows', wb.getWorksheet('السجل التفصيلي').actualRowCount === 36, String(wb.getWorksheet('السجل التفصيلي').actualRowCount))
  ;[dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'CSV', exact: true }).click()])
  const csvPath = join('test-results', dl.suggestedFilename())
  await dl.saveAs(csvPath)
  const csv = readFileSync(csvPath, 'utf8')
  check('CSV export', csv.startsWith('\uFEFF') && csv.trim().split('\r\n').length === 36)
  await page.emulateMedia({ media: 'print' })
  const pdf = await page.pdf({ format: 'A4', landscape: true, printBackground: true })
  check('PDF report (print)', pdf.length > 20000 && (await page.getByText('تقرير حالة تسليمات واعتمادات المخططات الهندسية').isVisible()), `${pdf.length} bytes`)
  if (SHOTS) {
    const { writeFileSync } = await import('node:fs')
    writeFileSync(join(SHOTS, 'report.pdf'), pdf)
  }
  await page.emulateMedia({ media: 'screen' })

  // ------------------------------------------------------------ duplicate protection
  await page.getByRole('button', { name: 'رفع الملفات', exact: true }).click()
  await page.getByTestId('file-input').setInputFiles('public/sample-data/03-health-center-consultant-review.csv')
  await waitJobs(1)
  await page.locator('[data-testid=job][data-status=review]').getByRole('button', { name: 'اعتماد في لوحة المؤشرات' }).click()
  await page.getByTestId('committed').first().waitFor()
  check('re-import is not double counted', /أضيف 0 سجل وتم تجاهل 10 سجل مكرر/.test(await page.getByTestId('committed').first().innerText()))

  // ------------------------------------------------------------ persistence + deletion
  await page.reload()
  await page.getByRole('button', { name: 'لوحة المؤشرات', exact: true }).click()
  check('data persists after reload', (await kpi('approved')) === '13')
  await page.getByRole('button', { name: 'رفع الملفات', exact: true }).click()
  page.once('dialog', (d) => d.accept())
  await page.getByRole('button', { name: 'حذف 04-transmittal-TR-045.docx' }).click()
  await page.waitForTimeout(400)
  await page.getByRole('button', { name: 'لوحة المؤشرات', exact: true }).click()
  check('delete a file recalculates (latest revision falls back)', (await kpi('approved')) === '14' && (await kpi('under_review')) === '5' && (await kpi('not_submitted')) === '6', `${await kpi('approved')}/${await kpi('under_review')}/${await kpi('not_submitted')}`)

  // ------------------------------------------------------------ scanned PDF (OCR path)
  await page.getByRole('button', { name: 'رفع الملفات', exact: true }).click()
  await page.getByTestId('file-input').setInputFiles('tests/fixtures/scanned-page.pdf')
  await page.waitForFunction(() => [...document.querySelectorAll('[data-testid=job]')].some((j) => j.dataset.file === 'scanned-page.pdf' && ['review', 'error'].includes(j.dataset.status)), null, { timeout: 180000 })
  const scanJob = page.locator('[data-testid=job][data-file="scanned-page.pdf"]')
  const scanText = await scanJob.innerText()
  check('scanned PDF read with OCR', /TSP-AR-001/.test(await scanJob.locator('[data-testid=review-table]').evaluate((t) => [...t.querySelectorAll('input')].map((i) => i.value).join(' '))) && scanText.includes('OCR'))

  check('no request to any external host', external.length === 0, external.join(', '))
  check('no page errors / CSP violations', errors.length === 0, errors.join(' | ').slice(0, 500))
} catch (e) {
  check('unexpected error', false, e.stack)
} finally {
  await browser.close()
  server.kill()
}
console.log(results.join('\n'))
console.log(failures ? `\n${failures} check(s) failed` : '\nAll end-to-end checks passed')
process.exit(failures ? 1 : 0)
