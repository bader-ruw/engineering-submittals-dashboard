import type { ApprovalStatus, Discipline, Phase, RowKind, StatusCategory, SubmissionStatus } from '../types'

export const UNSPECIFIED = 'غير محدد'

export const PHASE_LABELS: Record<Phase, string> = {
  design: 'Design Drawings',
  shop: 'Shop Drawings',
  asbuilt: 'As-Built Drawings',
}
export const PHASE_AR: Record<Phase, string> = {
  design: 'مخططات التصميم',
  shop: 'المخططات التنفيذية',
  asbuilt: 'مخططات كما نُفّذ',
}
export const PHASE_ORDER: Phase[] = ['design', 'shop', 'asbuilt']

export const DISCIPLINE_LABELS: Record<Discipline, string> = {
  architectural: 'معماري',
  structural: 'إنشائي',
  electrical: 'كهربائي',
  mechanical: 'ميكانيكي',
  plumbing: 'صحي',
  fire: 'مكافحة الحريق',
  civil: 'مدني',
  landscape: 'تنسيق المواقع',
  infrastructure: 'بنية تحتية',
  interior: 'تصميم داخلي',
  other: 'أخرى',
}

export const APPROVAL_LABELS: Record<ApprovalStatus, string> = {
  approved: 'معتمد (A)',
  approved_as_noted: 'معتمد مع ملاحظات (B)',
  revise_resubmit: 'يعدّل ويعاد تقديمه (C)',
  rejected: 'مرفوض (D)',
  under_review: 'قيد المراجعة',
  not_submitted: 'لم يُقدَّم',
}

export const SUBMISSION_LABELS: Record<SubmissionStatus, string> = {
  submitted: 'مُقدَّم',
  resubmitted: 'أعيد تقديمه',
  not_submitted: 'لم يُقدَّم',
}

export const CATEGORY_LABELS: Record<StatusCategory, string> = {
  approved: 'معتمد',
  under_review: 'قيد المراجعة',
  revise: 'مطلوب تعديل',
  rejected: 'مرفوض',
  not_submitted: 'لم يُقدَّم',
  unknown: 'حالة غير محددة',
}

export const CATEGORY_ORDER: StatusCategory[] = ['approved', 'under_review', 'revise', 'rejected', 'not_submitted', 'unknown']

/** Status colours (validated: see README "Design"). Always shown together with a text label. */
export const CATEGORY_COLORS: Record<StatusCategory, string> = {
  approved: '#0a9a20',
  under_review: '#257de0',
  revise: '#f29a3a',
  rejected: '#dc3c3d',
  not_submitted: '#8a94a3',
  unknown: '#cbd2db',
}

export const KIND_LABELS: Record<RowKind, string> = {
  submittal: 'تسليم / اعتماد',
  required: 'مخطط مطلوب (سجل المخططات)',
  final_approval: 'اعتماد نهائي للمشروع',
}

export const METHOD_LABELS = { table: 'جدول', text: 'نص', ocr: 'OCR' } as const
