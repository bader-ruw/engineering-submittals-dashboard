import { describe, expect, it } from 'vitest'
import { interpret } from '../src/lib/extract/interpret'
import type { ParsedFile } from '../src/lib/extract/model'

const table = (rows: (string | number | null)[][], context: string[] = []): ParsedFile => ({
  fileName: 't.xlsx',
  warnings: [],
  units: [{ kind: 'table', location: 'ورقة: Log', method: 'table', rows, context }],
})

describe('interpret tables', () => {
  it('maps Arabic headers after a title row and keeps the source', () => {
    const res = interpret(
      table([
        ['سجل تسليمات المخططات'],
        ['اسم المشروع:', 'مدرسة الريادة'],
        [],
        ['م', 'رقم المخطط', 'اسم المخطط', 'التخصص', 'رقم المراجعة', 'حالة الاعتماد', 'تاريخ التسليم', 'تاريخ الاعتماد'],
        [1, 'RS-AR-101', 'مسقط الدور الأرضي', 'معماري', '0', 'معتمد مع ملاحظات', '2025-01-10', '2025-01-24'],
        [2, 'RS-ST-201', 'تفاصيل الأساسات', 'إنشائي', '1', 'مرفوض', '12/02/2025', null],
      ], ['Design Drawings']),
    )
    expect(res.rows).toHaveLength(2)
    const [a, b] = res.rows
    expect(a.projectName).toBe('مدرسة الريادة')
    expect(a.drawingNo).toBe('RS-AR-101')
    expect(a.approvalStatus).toBe('approved_as_noted')
    expect(a.phase).toBe('design')
    expect(a.inferred).toContain('phase')
    expect(a.submissionDate).toBe('2025-01-10')
    expect(a.source.location).toContain('صف 5')
    expect(b.approvalStatus).toBe('rejected')
    expect(b.submissionDate).toBe('2025-02-12')
    expect(b.approvalDate).toBeNull()
  })

  it('treats a list without status columns as a required-drawings register', () => {
    const res = interpret(table([['Project', 'Drawing No', 'Title', 'Discipline', 'Phase'], ['HC', 'HC-AR-1', 'Plan', 'Arch', 'Design']]))
    expect(res.rows[0].kind).toBe('required')
  })

  it('section rows set phase/discipline; missing values stay null', () => {
    const res = interpret(table([['Drawing No', 'Title', 'Rev', 'Status'], ['ELECTRICAL SHOP DRAWINGS'], ['X-EL-1', 'Lighting', 'A', 'Under Review'], ['X-EL-2', 'Power', '', '']]))
    expect(res.rows).toHaveLength(2)
    expect(res.rows[0].discipline).toBe('electrical')
    expect(res.rows[0].phase).toBe('shop')
    expect(res.rows[1].approvalStatus).toBeNull()
    expect(res.rows[1].submissionStatus).toBeNull()
    expect(res.rows[1].projectName).toBeNull()
  })

  it('project final approval row without drawing', () => {
    const res = interpret(table([['Project', 'Drawing No', 'Status', 'Approval Date'], ['Health Center', '', 'Final Approval Granted', '2025-06-01']]))
    expect(res.rows[0].kind).toBe('final_approval')
    expect(res.rows[0].finalApprovalGranted).toBe(true)
    expect(res.rows[0].approvalDate).toBe('2025-06-01')
  })
})

describe('interpret text', () => {
  it('key/value transmittal + drawing lines + final approval', () => {
    const res = interpret({
      fileName: 'letter.docx',
      warnings: [],
      units: [
        {
          kind: 'text',
          location: 'نص المستند',
          method: 'text',
          context: [],
          lines: [
            'Project: Municipal Services Building',
            'Drawing No: MSB-ME-301',
            'Title: HVAC Layout',
            'Revision: 2',
            'Status: Approved',
            'MSB-PL-401 Rev 1 – Water supply riser – Rejected, submitted on 2025-04-02',
            'The project has received Final Approval on 2025-09-30.',
          ],
        },
      ],
    })
    expect(res.rows).toHaveLength(3)
    const [kv, line, fin] = res.rows
    expect(kv).toMatchObject({ projectName: 'Municipal Services Building', drawingNo: 'MSB-ME-301', drawingTitle: 'HVAC Layout', revision: '2', approvalStatus: 'approved' })
    expect(line).toMatchObject({ drawingNo: 'MSB-PL-401', revision: '1', approvalStatus: 'rejected', submissionDate: '2025-04-02', drawingTitle: 'Water supply riser' })
    expect(fin).toMatchObject({ kind: 'final_approval', projectName: 'Municipal Services Building', finalApprovalGranted: true, approvalDate: '2025-09-30' })
  })
})
