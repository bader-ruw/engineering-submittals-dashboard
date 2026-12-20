import { describe, expect, it } from 'vitest'
import { kindConflicts } from '../src/lib/kind'
import type { ExtractedRow } from '../src/types'

const r = (p: Partial<ExtractedRow>): ExtractedRow => ({
  id: Math.random().toString(36),
  kind: 'submittal',
  projectName: 'P',
  drawingNo: 'A-1',
  drawingTitle: null,
  phase: null,
  discipline: null,
  revision: null,
  submissionStatus: null,
  approvalStatus: null,
  rawStatus: null,
  submissionDate: null,
  approvalDate: null,
  source: { fileName: 'f', location: 'l', method: 'table' },
  inferred: [],
  ...p,
})

describe('kind conflicts', () => {
  it('no warning when the classification matches the content', () => {
    expect(kindConflicts([r({ kind: 'required', requiredEvidence: 'MDL' })], 'required')).toEqual([])
    expect(kindConflicts([r({ approvalStatus: 'approved' })], 'submittal')).toEqual([])
  })
  it('warns when making rows required without explicit evidence or while they carry statuses', () => {
    const w = kindConflicts([r({ approvalStatus: 'approved', rawStatus: 'Approved' })], 'required')
    expect(w).toHaveLength(2)
    expect(w.join(' ')).toContain('صراحةً')
    expect(w.join(' ')).toContain('ستُحذف')
  })
  it('warns when a stated register is turned into submittals', () => {
    const w = kindConflicts([r({ kind: 'required', requiredEvidence: 'Master Drawing List' })], 'submittal')
    expect(w.join(' ')).toContain('«Master Drawing List»')
  })
  it('warns when a row becomes a final approval statement', () => {
    expect(kindConflicts([r({})], 'final_approval')).toHaveLength(1)
  })
})
