// Copies the OCR engine (Tesseract) and its Arabic/English language data into public/ocr
// so that OCR runs fully inside the browser with no request to any external server.
import { cpSync, mkdirSync, readdirSync, existsSync } from 'node:fs'
import { join } from 'node:path'

const root = process.cwd()
const out = join(root, 'public', 'ocr')
mkdirSync(join(out, 'core'), { recursive: true })
mkdirSync(join(out, 'lang'), { recursive: true })

cpSync(join(root, 'node_modules/tesseract.js/dist/worker.min.js'), join(out, 'worker.min.js'))
const coreDir = join(root, 'node_modules/tesseract.js-core')
for (const f of readdirSync(coreDir)) {
  if (/^tesseract-core.*lstm\.wasm\.js$/.test(f)) cpSync(join(coreDir, f), join(out, 'core', f))
}
for (const lang of ['ara', 'eng']) {
  const src = join(root, `node_modules/@tesseract.js-data/${lang}/4.0.0_best_int/${lang}.traineddata.gz`)
  if (!existsSync(src)) throw new Error(`Missing OCR language data: ${src}`)
  cpSync(src, join(out, 'lang', `${lang}.traineddata.gz`))
}
// PDF.js worker + character maps / fonts / decoders (needed for Arabic & CJK fonts and scanned images)
const pdfOut = join(root, 'public', 'pdfjs')
mkdirSync(pdfOut, { recursive: true })
cpSync(join(root, 'node_modules/pdfjs-dist/build/pdf.worker.min.mjs'), join(pdfOut, 'pdf.worker.min.mjs'))
for (const dir of ['cmaps', 'standard_fonts', 'wasm', 'iccs']) {
  const src = join(root, 'node_modules/pdfjs-dist', dir)
  if (existsSync(src)) cpSync(src, join(pdfOut, dir), { recursive: true })
}
console.log('OCR + PDF.js assets copied to public/ (ocr/, pdfjs/)')
