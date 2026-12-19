/**
 * In-browser OCR (Tesseract.js) with Arabic + English models served from this app (public/ocr).
 * No image or text leaves the browser.
 */
import type { Worker } from 'tesseract.js'
import type { PosItem } from './grid'
import type { ProgressFn } from './model'

let workerPromise: Promise<Worker> | null = null
let progressListener: ProgressFn | null = null

function base(): string {
  const b = import.meta.env?.BASE_URL ?? '/'
  return new URL(b, window.location.href).href.replace(/\/$/, '')
}

async function getWorker(): Promise<Worker> {
  if (!workerPromise) {
    workerPromise = (async () => {
      const { createWorker, OEM } = await import('tesseract.js')
      const root = base()
      const worker = await createWorker(['ara', 'eng'], OEM.LSTM_ONLY, {
        workerPath: `${root}/ocr/worker.min.js`,
        corePath: `${root}/ocr/core`,
        langPath: `${root}/ocr/lang`,
        gzip: true,
        cacheMethod: 'none',
        workerBlobURL: false,
        logger: (m: { status: string; progress: number }) => {
          if (progressListener && m.status === 'recognizing text') progressListener('التعرف الضوئي على النص (OCR)…', m.progress)
        },
      })
      // Tesseract.js defaults to PSM 6 (single uniform block), which garbles tables; use automatic layout analysis.
      await worker.setParameters({ tessedit_pageseg_mode: '3' as never, preserve_interword_spaces: '1' })
      return worker
    })().catch((e) => {
      workerPromise = null
      throw e
    })
  }
  return workerPromise
}

interface TWord {
  text: string
  confidence: number
  bbox: { x0: number; y0: number; x1: number; y1: number }
}

/** Recognises an image/canvas and returns positioned words (confidence ≥ 35). */
export async function ocrImage(image: HTMLCanvasElement | Blob | string, onProgress?: ProgressFn): Promise<PosItem[]> {
  progressListener = onProgress ?? null
  onProgress?.('تحميل محرك OCR (عربي + إنجليزي)…')
  const worker = await getWorker()
  const { data } = await worker.recognize(image, {}, { blocks: true, text: true })
  progressListener = null
  const items: PosItem[] = []
  for (const block of data.blocks ?? []) {
    for (const para of block.paragraphs ?? []) {
      for (const line of para.lines ?? []) {
        for (const w of (line.words ?? []) as TWord[]) {
          // table rules are often read as "|", "[", "]" … — drop them so they do not glue cells together
          const text = w.text?.replace(/^[|[\]{}‖¦_—–'"`©®]+|[|[\]{}‖¦_—–'"`©®]+$/g, '').trim()
          if (!text || w.confidence < 35) continue
          items.push({ text, x0: w.bbox.x0, x1: w.bbox.x1, y0: w.bbox.y0, y1: w.bbox.y1 })
        }
      }
    }
  }
  return items
}

/** Draws an image file onto a canvas, scaling small images up for better recognition. */
export async function imageToCanvas(blob: Blob): Promise<HTMLCanvasElement> {
  const bmp = await createImageBitmap(blob)
  const scale = bmp.width < 1600 ? Math.min(3, 2000 / bmp.width) : 1
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bmp.width * scale)
  canvas.height = Math.round(bmp.height * scale)
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height)
  bmp.close()
  binarize(canvas)
  return canvas
}

/**
 * Converts to black & white with Otsu's threshold. Tinted paper, scanner shading and coloured
 * table fills otherwise degrade recognition badly.
 */
export function binarize(canvas: HTMLCanvasElement): void {
  const ctx = canvas.getContext('2d')!
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height)
  const d = img.data
  const n = canvas.width * canvas.height
  const gray = new Uint8Array(n)
  const hist = new Array(256).fill(0)
  for (let i = 0; i < n; i++) {
    const g = Math.round(0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2])
    gray[i] = g
    hist[g]++
  }
  let sum = 0
  for (let t = 0; t < 256; t++) sum += t * hist[t]
  let sumB = 0
  let wB = 0
  let best = 0
  let threshold = 128
  for (let t = 0; t < 256; t++) {
    wB += hist[t]
    if (!wB) continue
    const wF = n - wB
    if (!wF) break
    sumB += t * hist[t]
    const mB = sumB / wB
    const mF = (sum - sumB) / wF
    const between = wB * wF * (mB - mF) * (mB - mF)
    if (between > best) {
      best = between
      threshold = t
    }
  }
  for (let i = 0; i < n; i++) {
    const v = gray[i] <= threshold ? 0 : 255
    d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v
    d[i * 4 + 3] = 255
  }
  ctx.putImageData(img, 0, 0)
}

export async function terminateOcr(): Promise<void> {
  if (workerPromise) {
    const w = await workerPromise.catch(() => null)
    workerPromise = null
    await w?.terminate()
  }
}
