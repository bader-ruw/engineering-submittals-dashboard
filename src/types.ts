export type Phase = 'design' | 'shop' | 'asbuilt'

export type Discipline =
  | 'architectural'
  | 'structural'
  | 'electrical'
  | 'mechanical'
  | 'plumbing'
  | 'fire'
  | 'civil'
  | 'landscape'
  | 'infrastructure'
  | 'interior'
  | 'other'

/** Consultant decision on a submitted drawing revision. */
export type ApprovalStatus =
  | 'approved' // Code A
  | 'approved_as_noted' // Code B — counted as "revision required" (owner decision)
  | 'revise_resubmit' // Code C
  | 'rejected' // Code D
  | 'under_review'
  | 'not_submitted'

export type SubmissionStatus = 'submitted' | 'resubmitted' | 'not_submitted'

/** KPI bucket a drawing falls into, based on its latest documented revision. */
export type StatusCategory = 'approved' | 'revise' | 'rejected' | 'under_review' | 'not_submitted' | 'unknown'

/** What a row of extracted data represents. */
export type RowKind =
  | 'submittal' // a submission / review record for a drawing revision
  | 'required' // a drawing listed in a required-drawings register (MDL)
  | 'final_approval' // an explicit project final-approval statement

export type ExtractionMethod = 'table' | 'text' | 'ocr'

export interface SourceRef {
  fileName: string
  /** Human readable location inside the file, e.g. "ورقة: Register — صف 12" */
  location: string
  method: ExtractionMethod
  /** The original text the row was read from (trimmed). */
  excerpt?: string
}

export type FieldKey =
  | 'projectName'
  | 'drawingNo'
  | 'drawingTitle'
  | 'phase'
  | 'discipline'
  | 'revision'
  | 'submissionStatus'
  | 'approvalStatus'
  | 'submissionDate'
  | 'approvalDate'

export interface ExtractedRow {
  id: string
  kind: RowKind
  projectName: string | null
  drawingNo: string | null
  drawingTitle: string | null
  phase: Phase | null
  discipline: Discipline | null
  revision: string | null
  submissionStatus: SubmissionStatus | null
  approvalStatus: ApprovalStatus | null
  /** Status text exactly as written in the source. */
  rawStatus: string | null
  /** ISO yyyy-mm-dd */
  submissionDate: string | null
  approvalDate: string | null
  /** For final_approval rows: whether the statement grants final approval or says it is pending. */
  finalApprovalGranted?: boolean
  source: SourceRef
  /** Fields that were derived from context (sheet name, heading, drawing-number code) rather than read from the row itself. */
  inferred: FieldKey[]
  /**
   * The text in the source that explicitly identifies a required-drawings register (MDL), e.g. the
   * sheet name "Health Center MDL" or the title "سجل المخططات المطلوبة". Only rows with this evidence
   * are classified as required drawings automatically.
   */
  requiredEvidence?: string | null
}

export interface StoredRow extends ExtractedRow {
  batchId: string
  /** Monotonic import order, used as the last tie-breaker for "latest". */
  seq: number
}

export interface ImportBatch {
  id: string
  fileName: string
  fileSize: number
  importedAt: string
  rowCount: number
  skippedDuplicates: number
}

export interface Drawing {
  key: string
  projectName: string | null
  drawingNo: string
  drawingTitle: string | null
  phase: Phase | null
  discipline: Discipline | null
  currentRevision: string | null
  approvalStatus: ApprovalStatus | null
  submissionStatus: SubmissionStatus | null
  rawStatus: string | null
  category: StatusCategory
  /** Explains a derived category, e.g. submitted without a recorded decision. */
  categoryNote: string | null
  submissionDate: string | null
  approvalDate: string | null
  /** Listed in a required-drawings register. */
  inRequiredRegister: boolean
  /** The drawing's project has a required-drawings register; only then can "not submitted" be counted. */
  projectHasRegister: boolean
  /** All submittal records for this drawing, latest first. */
  history: StoredRow[]
  /** The record(s) that define the current status. */
  currentSources: SourceRef[]
}

export interface ProjectFinalApproval {
  projectName: string
  granted: boolean
  date: string | null
  rawStatus: string | null
  source: SourceRef
}

export interface Filters {
  project: string
  phase: string
  discipline: string
  category: string
}
