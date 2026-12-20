import { describe, expect, it } from 'vitest'
import { computeKpis, deriveDrawings, deriveFinalApprovals } from '../src/lib/derive'
import { fingerprint } from '../src/lib/db'
import type { StoredRow } from '../src/types'

let seq = 0
const row = (p: Partial<StoredRow>): StoredRow => ({
  id: `r${++seq}`,
  seq,
  batchId: 'b',
  kind: 'submittal',
  projectName: 'P1',
  drawingNo: 'A-101',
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

describe('derive', () => {
  it('counts a drawing once and uses the latest revision', () => {
    const d = deriveDrawings([
      row({ revision: '0', approvalStatus: 'rejected' }),
      row({ revision: '2', approvalStatus: 'approved' }),
      row({ revision: '1', approvalStatus: 'revise_resubmit' }),
    ])
    expect(d).toHaveLength(1)
    expect(d[0].currentRevision).toBe('2')
    expect(d[0].category).toBe('approved')
    expect(d[0].history.map((h) => h.revision)).toEqual(['2', '1', '0'])
  })

  it('merges records of the same revision chronologically (submission then decision)', () => {
    const d = deriveDrawings([
      row({ drawingNo: 'A 101', revision: '1', approvalStatus: 'approved', approvalDate: '2025-02-10' }),
      row({ revision: '1', approvalStatus: 'under_review', submissionDate: '2025-02-01' }),
    ])
    expect(d).toHaveLength(1)
    expect(d[0].approvalStatus).toBe('approved')
    expect(d[0].submissionDate).toBe('2025-02-01')
  })

  it('Code B counts as revision required', () => {
    const d = deriveDrawings([row({ approvalStatus: 'approved_as_noted' })])
    expect(d[0].category).toBe('revise')
  })

  it('required register drawings without submission are not submitted', () => {
    const d = deriveDrawings([row({ kind: 'required', drawingNo: 'A-102' }), row({ kind: 'required' }), row({ approvalStatus: 'approved' })])
    const k = computeKpis(d)
    expect(k.totalDrawings).toBe(2)
    expect(k.not_submitted).toBe(1)
    expect(k.submitted).toBe(1)
    expect(k.approvalRate).toBe(1)
    expect(d.find((x) => x.drawingNo === 'A-101')!.inRequiredRegister).toBe(true)
  })

  it('without a register, "not submitted" is neither counted nor treated as a submittal', () => {
    const d = deriveDrawings([row({ approvalStatus: 'approved' }), row({ drawingNo: 'A-102', submissionStatus: 'not_submitted', approvalStatus: 'not_submitted' })])
    const k = computeKpis(d)
    expect(k.hasRequiredRegister).toBe(false)
    expect(k.not_submitted).toBe(0)
    expect(k.submitted).toBe(1)
    expect(k.approvalRate).toBe(1)
    const x = d.find((y) => y.drawingNo === 'A-102')!
    expect(x.category).toBe('unknown')
    expect(x.approvalStatus).toBe('not_submitted')
    expect(x.categoryNote).toContain('لا يتوفر سجل مخططات مطلوبة')
  })

  it('a register only covers its own project', () => {
    const d = deriveDrawings([row({ kind: 'required', projectName: 'P1' }), row({ projectName: 'P2', submissionStatus: 'not_submitted' })])
    expect(d.find((x) => x.projectName === 'P1')!.category).toBe('not_submitted')
    expect(d.find((x) => x.projectName === 'P2')!.category).toBe('unknown')
    expect(computeKpis(d.filter((x) => x.projectName === 'P2')).hasRequiredRegister).toBe(false)
  })

  it('does not invent a status', () => {
    const d = deriveDrawings([row({})])
    expect(d[0].category).toBe('unknown')
    const s = deriveDrawings([row({ submissionStatus: 'submitted' })])
    expect(s[0].category).toBe('under_review')
    expect(s[0].categoryNote).toBeTruthy()
  })

  it('splits by phase when the same number is reused', () => {
    const d = deriveDrawings([row({ phase: 'shop', approvalStatus: 'approved' }), row({ phase: 'asbuilt', approvalStatus: 'under_review' })])
    expect(d).toHaveLength(2)
  })

  it('final approval is separate from drawing approval', () => {
    const rows = [row({ approvalStatus: 'approved' }), row({ kind: 'final_approval', drawingNo: null, finalApprovalGranted: false, approvalDate: '2025-01-01' }), row({ kind: 'final_approval', drawingNo: null, finalApprovalGranted: true, approvalDate: '2025-05-01' })]
    expect(deriveDrawings(rows)).toHaveLength(1)
    const f = deriveFinalApprovals(rows)
    expect(f).toHaveLength(1)
    expect(f[0].granted).toBe(true)
  })

  it('fingerprint ignores ids/sources (duplicate detection)', () => {
    const a = row({ revision: '1', approvalStatus: 'approved' })
    const b = row({ revision: '1', approvalStatus: 'approved', source: { fileName: 'x', location: 'y', method: 'ocr' } })
    expect(fingerprint(a)).toBe(fingerprint(b))
  })
})
