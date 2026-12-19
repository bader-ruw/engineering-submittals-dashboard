import type { ExtractedRow, ExtractionMethod } from '../../types'

export type CellValue = string | number | Date | boolean | null

/** A table found in a file (spreadsheet sheet, Word/PowerPoint table, or a table rebuilt from PDF/OCR word positions). */
export interface TableUnit {
  kind: 'table'
  location: string
  method: ExtractionMethod
  rows: CellValue[][]
  /** Location label of each row, e.g. "صف 12". Falls back to the index. */
  rowLabels?: string[]
  /** Nearby text that describes the table (sheet name, heading above it). */
  context: string[]
}

/** Free text (paragraphs, slide text, PDF/OCR lines that are not part of a table). */
export interface TextUnit {
  kind: 'text'
  location: string
  method: ExtractionMethod
  lines: string[]
  lineLabels?: string[]
  context: string[]
}

export type Unit = TableUnit | TextUnit

export interface ParsedFile {
  fileName: string
  units: Unit[]
  warnings: string[]
}

export interface ExtractionResult {
  fileName: string
  rows: ExtractedRow[]
  warnings: string[]
  /** Short description of what was read, e.g. "3 جداول، 120 سطر نص، OCR لصفحتين" */
  summary: string
}

export type ProgressFn = (message: string, ratio?: number) => void
