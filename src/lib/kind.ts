import type { ExtractedRow, RowKind } from '../types'

/** The row carries status or date data read from the source (would be discarded if it became a required-drawing row). */
export function hasSubmissionData(r: ExtractedRow): boolean {
  return !!(r.approvalStatus || r.submissionStatus || r.submissionDate || r.approvalDate || r.rawStatus)
}

/**
 * Reasons why re-classifying `rows` as `target` contradicts what was read from the file.
 * An empty list means the change is consistent with the content.
 */
export function kindConflicts(rows: ExtractedRow[], target: RowKind): string[] {
  const changing = rows.filter((r) => r.kind !== target)
  if (!changing.length) return []
  const out: string[] = []
  const n = (count: number) => (count === 1 ? 'سجل واحد' : `${count} سجل`)

  const wasFinal = changing.filter((r) => r.kind === 'final_approval')
  if (wasFinal.length) out.push(`${n(wasFinal.length)} بيان اعتماد نهائي للمشروع سيُفقد معناه.`)

  if (target === 'required') {
    const noEvidence = changing.filter((r) => r.kind !== 'final_approval' && !r.requiredEvidence)
    if (noEvidence.length) out.push(`لا يرد في المصدر ما يدل صراحةً على أن ${noEvidence.length === 1 ? 'هذا السجل' : `هذه السجلات (${noEvidence.length})`} ضمن سجل مخططات مطلوبة.`)
    const withData = changing.filter((r) => r.kind === 'submittal' && hasSubmissionData(r))
    if (withData.length) out.push(`${n(withData.length)} يحتوي حالة أو تواريخ تسليم/اعتماد مقروءة من الملف، وستُحذف عند الاعتماد.`)
  }
  if (target === 'submittal') {
    const evidence = changing.filter((r) => r.kind === 'required' && r.requiredEvidence)
    if (evidence.length) {
      const quotes = [...new Set(evidence.map((r) => r.requiredEvidence))].slice(0, 3).map((e) => `«${e}»`).join('، ')
      out.push(`${n(evidence.length)} ورد في المصدر صراحةً أنه سجل مخططات مطلوبة: ${quotes}. بدونه لن تُحتسب «لم تُقدَّم» لهذه المخططات.`)
    }
  }
  if (target === 'final_approval') {
    out.push(`${n(changing.length)} لا يحتوي بيان اعتماد نهائي صريح للمشروع.`)
  }
  return out
}

/** Ask the user to confirm a re-classification that contradicts the file's content. Returns true when allowed. */
export function confirmKindChange(rows: ExtractedRow[], target: RowKind): boolean {
  const reasons = kindConflicts(rows, target)
  if (!reasons.length) return true
  return window.confirm(`تحذير: هذا التصنيف يتعارض مع محتوى الملف.\n\n- ${reasons.join('\n- ')}\n\nهل تريد المتابعة رغم ذلك؟`)
}
