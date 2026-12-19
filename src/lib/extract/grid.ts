/**
 * Rebuilds lines, cells and tables from positioned words (PDF text items or OCR words).
 * Coordinates: x grows to the right, y grows downwards.
 */
import type { ExtractionMethod } from '../../types'
import type { CellValue, TableUnit, TextUnit, Unit } from './model'

export interface PosItem {
  text: string
  x0: number
  x1: number
  y0: number
  y1: number
}

interface Cell {
  text: string
  x0: number
  x1: number
}

export interface Line {
  y: number
  h: number
  cells: Cell[]
  text: string
}

const ARABIC = /[\u0600-\u06FF]/g

function isMostlyArabic(s: string): boolean {
  const ar = (s.match(ARABIC) || []).length
  const latin = (s.match(/[A-Za-z]/g) || []).length
  return ar > latin
}

function joinCellItems(items: PosItem[]): string {
  const sorted = [...items].sort((a, b) => a.x0 - b.x0)
  const all = sorted.map((i) => i.text).join(' ')
  const ordered = isMostlyArabic(all) ? [...sorted].reverse() : sorted
  return ordered
    .map((i) => i.text.trim())
    .filter(Boolean)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function buildLines(items: PosItem[]): Line[] {
  const clean = items.filter((i) => i.text && i.text.trim() !== '' && i.y1 > i.y0)
  if (!clean.length) return []
  const sorted = [...clean].sort((a, b) => (a.y0 + a.y1) / 2 - (b.y0 + b.y1) / 2 || a.x0 - b.x0)
  const groups: PosItem[][] = []
  let current: PosItem[] = []
  let curY = 0
  let curH = 0
  for (const it of sorted) {
    const yc = (it.y0 + it.y1) / 2
    const h = it.y1 - it.y0
    if (current.length && Math.abs(yc - curY) <= Math.max(curH, h) * 0.5) {
      current.push(it)
      curY = (curY * (current.length - 1) + yc) / current.length
      curH = Math.max(curH, h)
    } else {
      if (current.length) groups.push(current)
      current = [it]
      curY = yc
      curH = h
    }
  }
  if (current.length) groups.push(current)

  return groups.map((g) => {
    const h = median(g.map((i) => i.y1 - i.y0)) || 10
    const byX = [...g].sort((a, b) => a.x0 - b.x0)
    const cellsItems: PosItem[][] = []
    for (const it of byX) {
      const last = cellsItems[cellsItems.length - 1]
      if (last) {
        const lastX1 = Math.max(...last.map((i) => i.x1))
        if (it.x0 - lastX1 < h * 1.1) {
          last.push(it)
          continue
        }
      }
      cellsItems.push([it])
    }
    const cells = cellsItems.map((ci) => ({
      text: joinCellItems(ci),
      x0: Math.min(...ci.map((i) => i.x0)),
      x1: Math.max(...ci.map((i) => i.x1)),
    }))
    const text = (isMostlyArabic(cells.map((c) => c.text).join(' ')) ? [...cells].reverse() : cells).map((c) => c.text).join(' | ')
    return { y: g.reduce((s, i) => s + (i.y0 + i.y1) / 2, 0) / g.length, h, cells, text }
  })
}

function median(arr: number[]): number {
  if (!arr.length) return 0
  const s = [...arr].sort((a, b) => a - b)
  return s[Math.floor(s.length / 2)]
}

function overlap(a: { x0: number; x1: number }, b: { x0: number; x1: number }): number {
  return Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0))
}

/** Turns positioned lines into table units (blocks of multi-column lines) and a text unit (the rest). */
export function linesToUnits(lines: Line[], location: string, method: ExtractionMethod, context: string[] = []): Unit[] {
  const units: Unit[] = []
  const textLines: string[] = []
  const textLabels: string[] = []
  let i = 0
  let tableNo = 0
  const flushText = () => {
    if (textLines.length) {
      units.push({ kind: 'text', location, method, lines: [...textLines], lineLabels: [...textLabels], context } as TextUnit)
      textLines.length = 0
      textLabels.length = 0
    }
  }
  while (i < lines.length) {
    if (lines[i].cells.length >= 3) {
      // grow a block: multi-column lines, tolerating single wrapped lines in between
      let j = i
      const block: { line: Line; idx: number }[] = []
      while (j < lines.length) {
        const l = lines[j]
        if (l.cells.length >= 2) {
          block.push({ line: l, idx: j })
          j++
        } else if (l.cells.length === 1 && j + 1 < lines.length && lines[j + 1].cells.length >= 2 && block.length) {
          block.push({ line: l, idx: j })
          j++
        } else break
      }
      if (block.filter((b) => b.line.cells.length >= 3).length >= 2) {
        const before = textLines.slice(-4)
        flushText()
        tableNo++
        const anchor = block.reduce((best, b) => (b.line.cells.length > best.line.cells.length ? b : best), block[0]).line
        const cols = anchor.cells.map((c) => ({ x0: c.x0, x1: c.x1 }))
        const rows: CellValue[][] = []
        const labels: string[] = []
        for (const { line, idx } of block) {
          const row: string[] = cols.map(() => '')
          for (const c of line.cells) {
            let best = -1
            let bestOv = 0
            cols.forEach((col, k) => {
              const ov = overlap(col, c)
              if (ov > bestOv) {
                bestOv = ov
                best = k
              }
            })
            if (best < 0) {
              const cx = (c.x0 + c.x1) / 2
              let bestD = Infinity
              cols.forEach((col, k) => {
                const d = Math.abs((col.x0 + col.x1) / 2 - cx)
                if (d < bestD) {
                  bestD = d
                  best = k
                }
              })
            }
            row[best] = row[best] ? `${row[best]} ${c.text}` : c.text
          }
          rows.push(row)
          labels.push(`سطر ${idx + 1}`)
        }
        units.push({
          kind: 'table',
          location: `${location} — جدول ${tableNo}`,
          method,
          rows,
          rowLabels: labels,
          context: [...context, ...before],
        } as TableUnit)
        i = j
        continue
      }
    }
    textLines.push(lines[i].text)
    textLabels.push(`سطر ${i + 1}`)
    i++
  }
  flushText()
  return units
}
