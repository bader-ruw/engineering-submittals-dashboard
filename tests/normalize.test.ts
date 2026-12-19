import { describe, expect, it } from 'vitest'
import { cleanRevision, compareRevision, disciplineFromDrawingNo, findDrawingNumbers, parseDate, parseDiscipline, parsePhase, parseStatus } from '../src/lib/normalize'

describe('parseStatus', () => {
  it.each([
    ['Approved', 'approved'],
    ['A - Approved', 'approved'],
    ['Code A', 'approved'],
    ['No Exception Taken', 'approved'],
    ['معتمد', 'approved'],
    ['Approved as Noted', 'approved_as_noted'],
    ['Approved with comments', 'approved_as_noted'],
    ['معتمد مع ملاحظات', 'approved_as_noted'],
    ['Revise & Resubmit', 'revise_resubmit'],
    ['يعدل ويعاد تقديمه', 'revise_resubmit'],
    ['مطلوب تعديل', 'revise_resubmit'],
    ['Rejected', 'rejected'],
    ['Not Approved', 'rejected'],
    ['مرفوض', 'rejected'],
    ['غير معتمد', 'rejected'],
    ['Under Review', 'under_review'],
    ['قيد المراجعة', 'under_review'],
    ['Pending', 'under_review'],
    ['Not Submitted', 'not_submitted'],
    ['لم يتم التقديم', 'not_submitted'],
  ])('%s → %s', (text, expected) => {
    expect(parseStatus(text).approval).toBe(expected)
  })

  it('bare codes only in code columns', () => {
    expect(parseStatus('B', true).approval).toBe('approved_as_noted')
    expect(parseStatus('C', true).approval).toBe('revise_resubmit')
    expect(parseStatus('D', true).approval).toBe('rejected')
    expect(parseStatus('B').approval).toBeNull()
  })

  it('submission status', () => {
    expect(parseStatus('Submitted').submission).toBe('submitted')
    expect(parseStatus('Submitted').approval).toBeNull()
    expect(parseStatus('Resubmitted').submission).toBe('resubmitted')
    expect(parseStatus('Resubmitted').approval).toBeNull()
    expect(parseStatus('تم التسليم').submission).toBe('submitted')
  })

  it('final approval statements', () => {
    expect(parseStatus('Final Approval Granted').final).toBe('granted')
    expect(parseStatus('تم منح الاعتماد النهائي للمشروع').final).toBe('granted')
    expect(parseStatus('Final approval: pending').final).toBe('pending')
    expect(parseStatus('الاعتماد النهائي: لم يصدر بعد').final).toBe('pending')
  })
})

describe('phase / discipline', () => {
  it('phase', () => {
    expect(parsePhase('Shop Drawings')).toBe('shop')
    expect(parsePhase('المخططات التنفيذية')).toBe('shop')
    expect(parsePhase('As-Built')).toBe('asbuilt')
    expect(parsePhase('مخططات كما نفذ')).toBe('asbuilt')
    expect(parsePhase('Design Drawings')).toBe('design')
    expect(parsePhase('مخططات التصميم')).toBe('design')
    expect(parsePhase('AB', true)).toBe('asbuilt')
    expect(parsePhase('Interior Design')).toBeNull()
  })
  it('discipline', () => {
    expect(parseDiscipline('Architectural')).toBe('architectural')
    expect(parseDiscipline('إنشائي')).toBe('structural')
    expect(parseDiscipline('كهربائي')).toBe('electrical')
    expect(parseDiscipline('HVAC')).toBe('mechanical')
    expect(parseDiscipline('ME', true)).toBe('mechanical')
    expect(parseDiscipline('Elevators', true)).toBe('other')
    expect(disciplineFromDrawingNo('RSC-AR-101')).toBe('architectural')
    expect(disciplineFromDrawingNo('HC-ST-201')).toBe('structural')
    expect(disciplineFromDrawingNo('E-201')).toBe('electrical')
    expect(disciplineFromDrawingNo('X-100-22')).toBeNull()
  })
})

describe('dates', () => {
  it('formats', () => {
    expect(parseDate('2025-03-14')).toBe('2025-03-14')
    expect(parseDate('14/03/2025')).toBe('2025-03-14')
    expect(parseDate('03/14/2025')).toBe('2025-03-14')
    expect(parseDate('14-Mar-2025')).toBe('2025-03-14')
    expect(parseDate('March 4, 2025')).toBe('2025-03-04')
    expect(parseDate('١٤/٠٣/٢٠٢٥')).toBe('2025-03-14')
    expect(parseDate('14 مارس 2025')).toBe('2025-03-14')
    expect(parseDate(45730)).toBe('2025-03-14')
    expect(parseDate('31/02/2025')).toBeNull()
    expect(parseDate('n/a')).toBeNull()
  })
})

describe('revisions', () => {
  it('clean', () => {
    expect(cleanRevision('Rev 01')).toBe('01')
    expect(cleanRevision('R2')).toBe('2')
    expect(cleanRevision('B')).toBe('B')
    expect(cleanRevision('-')).toBeNull()
  })
  it('compare', () => {
    expect(compareRevision('0', '1')).toBeLessThan(0)
    expect(compareRevision('02', '10')).toBeLessThan(0)
    expect(compareRevision('A', 'B')).toBeLessThan(0)
    expect(compareRevision('P01', 'P02')).toBeLessThan(0)
    expect(compareRevision(null, '0')).toBeLessThan(0)
    expect(compareRevision('01', '1')).toBe(0)
  })
})

describe('drawing numbers in text', () => {
  it('finds codes', () => {
    expect(findDrawingNumbers('Drawing RSC-AR-101 Rev 2 Approved')).toEqual(['RSC-AR-101'])
    expect(findDrawingNumbers('Sheet A101 - Ground floor')).toEqual(['A101'])
    expect(findDrawingNumbers('Rev 01 dated 2025-01-01')).toEqual([])
  })
})
