import type { ApprovalStatus, Discipline, Phase, SubmissionStatus } from '../types'

const ARABIC_DIGITS = /[\u0660-\u0669\u06F0-\u06F9]/g

/** Basic clean-up: Arabic/Persian digits → ASCII, remove tatweel & diacritics, collapse whitespace. */
export function cleanText(input: unknown): string {
  if (input === null || input === undefined) return ''
  let s = String(input)
  s = s.replace(ARABIC_DIGITS, (d) => {
    const c = d.charCodeAt(0)
    return String(c >= 0x06f0 ? c - 0x06f0 : c - 0x0660)
  })
  s = s
    .replace(/[\u0640]/g, '') // tatweel
    .replace(/[\u064B-\u065F\u0670]/g, '') // harakat
    .replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, '') // bidi marks / zero width
    .replace(/[\u00A0\u2007\u202F]/g, ' ')
    .replace(/[\u2010-\u2015\u2212]/g, '-')
    .replace(/\u060C/g, ',')
    .replace(/\s+/g, ' ')
    .trim()
  return s
}

/** Case/letter-variant folded form used for matching (never for display). */
export function fold(input: unknown): string {
  return cleanText(input)
    .toLowerCase()
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
}

/** Folded and stripped of punctuation – for header/label matching. */
export function foldLabel(input: unknown): string {
  return fold(input)
    .replace(/[.:#()\[\]{}_/\\|*'"،؛:;,!?؟-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function hasAny(text: string, list: string[]): boolean {
  return list.some((k) => text.includes(k))
}

const f = (arr: string[]) => arr.map((s) => fold(s))

// ---------------------------------------------------------------- Status
const NOT_SUBMITTED = f(['not submitted', 'not yet submitted', 'pending submission', 'to be submitted', 'not issued', 'لم يقدم', 'لم يتم تقديم', 'لم يتم التقديم', 'لم يسلم', 'لم يتم التسليم', 'غير مقدم', 'لم تقدم', 'لم يُقدَّم'])
const FINAL = f(['final approval', 'final acceptance', 'الاعتماد النهائي', 'اعتماد نهائي', 'الموافقة النهائية', 'القبول النهائي'])
const FINAL_PENDING = /(^|\s)(not|no|لم|غير|لا|لن)\s|pending|awaiting|outstanding|بانتظار|قيد|جاري|معلق/
const REJECTED = f(['rejected', 'not approved', 'disapproved', 'مرفوض', 'رفض', 'غير معتمد', 'لم يعتمد'])
const AS_NOTED = f(['approved as noted', 'approved with comment', 'approved subject to', 'approved as commented', 'approved with notes', 'no objection with comment', 'معتمد مع ملاحظات', 'معتمد بملاحظات', 'موافق مع ملاحظات', 'موافقة مع ملاحظات', 'اعتماد مع ملاحظات', 'معتمدة مع ملاحظات'])
const REVISE = f(['revise and resubmit', 'revise & resubmit', 'revise/resubmit', 'revise resubmit', 'revise & re-submit', 'r&r', 'returned for correction', 'for correction', 'revision required', 'يعدل ويعاد', 'يعاد تقديم', 'يعاد التقديم', 'مطلوب تعديل', 'يتطلب تعديل', 'تعديل وإعادة', 'للتعديل', 'إعادة التقديم مطلوبة'])
const UNDER_REVIEW = f(['under review', 'in review', 'pending review', 'pending', 'awaiting', 'for review', 'for approval', 'reviewing', 'قيد المراجعة', 'تحت المراجعة', 'قيد الدراسة', 'قيد الاعتماد', 'بانتظار', 'جاري المراجعة', 'جار المراجعة', 'تحت الدراسة'])
const APPROVED = f(['approved', 'no exception taken', 'no objection', 'accepted', 'معتمد', 'تم الاعتماد', 'موافق عليه', 'موافق عليها', 'تمت الموافقة', 'مقبول'])
const RESUBMITTED = f(['resubmitted', 're-submitted', 'أعيد تقديمه', 'أعيد تقديمها', 'أعيد التقديم', 'تمت إعادة التقديم'])
const SUBMITTED = f(['submitted', 'issued for approval', 'issued for review', 'transmitted', 'مقدم', 'تم التقديم', 'تم التسليم', 'مسلم', 'تم الإرسال', 'تم تقديم', 'تم تسليم'])

export interface ParsedStatus {
  approval: ApprovalStatus | null
  submission: SubmissionStatus | null
  /** Final project approval phrase: granted / pending / not mentioned */
  final: 'granted' | 'pending' | null
}

/**
 * Interpret a status text. `isCodeColumn` allows bare review codes (A/B/C/D) which are only
 * meaningful inside a status/code column.
 */
export function parseStatus(input: unknown, isCodeColumn = false): ParsedStatus {
  const t = ` ${fold(input)} `
  const out: ParsedStatus = { approval: null, submission: null, final: null }
  if (!t.trim()) return out

  if (hasAny(t, FINAL)) {
    out.final = FINAL_PENDING.test(t) ? 'pending' : 'granted'
  }
  if (hasAny(t, NOT_SUBMITTED)) {
    out.approval = 'not_submitted'
    out.submission = 'not_submitted'
    return out
  }
  if (hasAny(t, RESUBMITTED)) out.submission = 'resubmitted'
  else if (hasAny(t, SUBMITTED)) out.submission = 'submitted'

  const code = t.match(/(?:^|[\s(])code\s*[-:]?\s*([abcd])(?=[\s).:-]|$)/)
  const bare = isCodeColumn ? t.trim().match(/^\(?([abcd])\)?(?:\s*[-:.)]|$)/) : null
  const letter = (code?.[1] ?? bare?.[1]) as 'a' | 'b' | 'c' | 'd' | undefined

  if (hasAny(t, REJECTED) || letter === 'd') out.approval = 'rejected'
  else if (hasAny(t, AS_NOTED) || letter === 'b') out.approval = 'approved_as_noted'
  else if (hasAny(t, REVISE) || letter === 'c' || /\bresubmit\b/.test(t)) out.approval = 'revise_resubmit'
  else if (hasAny(t, APPROVED) || letter === 'a') {
    out.approval = 'approved'
  } else if (hasAny(t, UNDER_REVIEW)) out.approval = 'under_review'

  // "Final approval" alone is not a drawing decision unless it says approved/granted.
  if (out.final && out.approval === null && out.final === 'granted') out.approval = 'approved'
  if (out.final === 'pending' && out.approval === 'under_review') out.approval = null
  return out
}

/** True if the text contains any recognisable status vocabulary. */
export function hasStatusWords(input: unknown): boolean {
  const p = parseStatus(input)
  return p.approval !== null || p.submission !== null || p.final !== null
}

// ---------------------------------------------------------------- Phase
export function parsePhase(input: unknown, isPhaseColumn = false): Phase | null {
  const t = fold(input)
  if (!t) return null
  if (/as[\s-]?built|as[\s-]?constructed|record drawing|كما (نفذ|بني|تم التنفيذ|تم تنفيذه)|كما نفذت|مخططات كما|المنفذه فعليا/.test(t)) return 'asbuilt'
  if (/shop|ورشه|تنفيذي|تفصيليه|التنفيذيه/.test(t)) return 'shop'
  if (/\bdesign\b|تصميم|تصميمي|التصميميه/.test(t) && !/interior design/.test(t)) return 'design'
  if (isPhaseColumn) {
    const s = t.replace(/[^a-z]/g, '')
    if (s === 'ab' || s === 'abd') return 'asbuilt'
    if (s === 'sd' || s === 'shd' || s === 'shopdwg') return 'shop'
    if (s === 'dd' || s === 'ifc' || s === 'cd') return 'design'
  }
  return null
}

// ---------------------------------------------------------------- Discipline
const DISC_WORDS: [Discipline, RegExp][] = [
  ['architectural', /architect|\barch\b|معماري|المعماري|العماره/],
  ['structural', /structur|\bstruct\b|انشاي|انشاءات|انشاات/],
  ['electrical', /electric|\belec\b|كهرباي|كهرباء|الكهرباء|low current|تيار خفيف/],
  ['mechanical', /mechanic|\bmech\b|hvac|ميكانيك|تكييف/],
  ['plumbing', /plumb|drainage|sanitary|صحي|الصحيه|سباكه|صرف/],
  ['fire', /fire|حريق|الحريق|اطفاء/],
  ['civil', /\bcivil\b|مدني|المدني/],
  ['landscape', /landscap|تنسيق|زراعه/],
  ['infrastructure', /infra|utilit|roads|بنيه تحتيه|البنيه التحتيه|طرق|مرافق/],
  ['interior', /interior|داخلي/],
]

const DISC_CODES: Record<string, Discipline> = {
  AR: 'architectural', ARC: 'architectural', ARCH: 'architectural', A: 'architectural',
  ST: 'structural', STR: 'structural', S: 'structural',
  EL: 'electrical', ELE: 'electrical', ELEC: 'electrical', E: 'electrical',
  ME: 'mechanical', MEC: 'mechanical', MECH: 'mechanical', M: 'mechanical', HVAC: 'mechanical',
  PL: 'plumbing', PLB: 'plumbing', P: 'plumbing',
  FF: 'fire', FP: 'fire', FS: 'fire',
  CV: 'civil', CIV: 'civil', C: 'civil',
  LS: 'landscape', LA: 'landscape', L: 'landscape',
  ID: 'interior',
}

export function parseDiscipline(input: unknown, isDisciplineColumn = false): Discipline | null {
  const t = fold(input)
  if (!t) return null
  for (const [d, re] of DISC_WORDS) if (re.test(t)) return d
  if (isDisciplineColumn) {
    const code = cleanText(input).toUpperCase().replace(/[^A-Z]/g, '')
    if (code.length >= 2 && DISC_CODES[code]) return DISC_CODES[code]
    if (code.length >= 2) return 'other'
  }
  return null
}

/** Discipline from standard codes inside a drawing number (e.g. RSC-AR-101, E-201). */
export function disciplineFromDrawingNo(drawingNo: string | null): Discipline | null {
  if (!drawingNo) return null
  const s = cleanText(drawingNo).toUpperCase()
  const tokens = s.split(/[-_./\s]+/).filter(Boolean)
  for (const tok of tokens) {
    const alpha = tok.replace(/\d+[A-Z]?$/, '')
    if (alpha.length >= 2 && DISC_CODES[alpha]) return DISC_CODES[alpha]
  }
  // single-letter code only for the simple form A-101 / A101
  const m = s.match(/^([A-Z])[-_.\s]?\d{2,4}[A-Z]?$/)
  if (m && DISC_CODES[m[1]]) return DISC_CODES[m[1]]
  return null
}

// ---------------------------------------------------------------- Dates
const MONTHS: Record<string, number> = {
  jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4, may: 5, jun: 6, june: 6,
  jul: 7, july: 7, aug: 8, august: 8, sep: 9, sept: 9, september: 9, oct: 10, october: 10, nov: 11, november: 11, dec: 12, december: 12,
  يناير: 1, فبراير: 2, مارس: 3, ابريل: 4, مايو: 5, يونيو: 6, يوليو: 7, اغسطس: 8, سبتمبر: 9, اكتوبر: 10, نوفمبر: 11, ديسمبر: 12,
  'كانون الثاني': 1, شباط: 2, اذار: 3, نيسان: 4, ايار: 5, حزيران: 6, تموز: 7, اب: 8, ايلول: 9, 'تشرين الاول': 10, 'تشرين الثاني': 11, 'كانون الاول': 12,
}

function iso(y: number, m: number, d: number): string | null {
  if (y < 100) y += 2000
  if (y < 1900 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null
  const dt = new Date(Date.UTC(y, m - 1, d))
  if (dt.getUTCMonth() !== m - 1) return null
  return `${y.toString().padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

export function parseDate(input: unknown): string | null {
  if (input === null || input === undefined || input === '') return null
  if (input instanceof Date) {
    if (isNaN(input.getTime())) return null
    return iso(input.getUTCFullYear(), input.getUTCMonth() + 1, input.getUTCDate())
  }
  if (typeof input === 'number') {
    // Excel serial date
    if (input > 20000 && input < 80000) {
      const ms = Math.round((input - 25569) * 86400 * 1000)
      const d = new Date(ms)
      return iso(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate())
    }
    return null
  }
  const s = fold(input)
  let m = s.match(/(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/)
  if (m) return iso(+m[1], +m[2], +m[3])
  m = s.match(/(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/)
  if (m) {
    let d = +m[1]
    let mo = +m[2]
    if (mo > 12 && d <= 12) [d, mo] = [mo, d] // clearly m/d/y
    return iso(+m[3], mo, d)
  }
  const monthNames = Object.keys(MONTHS).sort((a, b) => b.length - a.length).join('|')
  m = s.match(new RegExp(`(\\d{1,2})[\\s-]*(${monthNames})[a-z]*[\\s,-]*(\\d{2,4})`))
  if (m) return iso(+m[3], MONTHS[m[2]], +m[1])
  m = s.match(new RegExp(`(${monthNames})[a-z]*[\\s-]+(\\d{1,2})(?:st|nd|rd|th)?[\\s,]+(\\d{4})`))
  if (m) return iso(+m[3], MONTHS[m[1]], +m[2])
  return null
}

/** Finds date-looking substrings in free text (returns ISO dates in order of appearance). */
export function findDates(text: string): { iso: string; index: number; raw: string }[] {
  const s = cleanText(text)
  const out: { iso: string; index: number; raw: string }[] = []
  const monthNames = Object.keys(MONTHS).filter((k) => /^[a-z]+$/.test(k)).join('|')
  const re = new RegExp(`\\b(\\d{4}[-/.]\\d{1,2}[-/.]\\d{1,2}|\\d{1,2}[-/.]\\d{1,2}[-/.]\\d{2,4}|\\d{1,2}[\\s-](?:${monthNames})[a-z]*[\\s-]\\d{2,4})\\b`, 'gi')
  let m: RegExpExecArray | null
  while ((m = re.exec(s))) {
    const d = parseDate(m[1])
    if (d) out.push({ iso: d, index: m.index, raw: m[1] })
  }
  return out
}

// ---------------------------------------------------------------- Revision
export function cleanRevision(input: unknown): string | null {
  let s = cleanText(input)
  if (!s) return null
  s = s.replace(/^(revision|rev\.?|r\.?|مراجعة|المراجعة|إصدار|الإصدار|اصدار)\s*(no\.?|number|رقم)?\s*[:#-]?\s*/i, '')
  s = s.trim()
  if (!s || s === '-' || /^(n\/?a|na|none|لا يوجد)$/i.test(s)) return null
  if (s.length > 12) return null
  return s.toUpperCase()
}

interface RevKey {
  prefix: string
  num: number
  letter: string
}

function revKey(rev: string): RevKey {
  const s = rev.toUpperCase().replace(/\s+/g, '')
  const m = s.match(/^([A-Z]*?)0*(\d+)([A-Z]?)$/)
  if (m) return { prefix: m[1], num: +m[2], letter: m[3] }
  const l = s.match(/^([A-Z]+)$/)
  if (l) return { prefix: '', num: -1, letter: l[1] }
  return { prefix: s, num: -1, letter: '' }
}

/** Compares revisions: numbers numerically (0 < 1 < 10), letters alphabetically (A < B), "P01" < "P02". */
export function compareRevision(a: string | null, b: string | null): number {
  if (a === b) return 0
  if (a === null) return -1
  if (b === null) return 1
  const ka = revKey(a)
  const kb = revKey(b)
  if (ka.prefix !== kb.prefix) return ka.prefix < kb.prefix ? -1 : 1
  if (ka.num !== kb.num) return ka.num - kb.num
  if (ka.letter !== kb.letter) return ka.letter < kb.letter ? -1 : 1
  return 0
}

// ---------------------------------------------------------------- Identifiers
/** Key used to recognise the same drawing number written differently (spaces, underscores, dots). */
export function drawingKey(no: string): string {
  return cleanText(no)
    .toUpperCase()
    .replace(/[\s_./\\]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
}

export function projectKey(name: string | null): string {
  if (!name) return ''
  return foldLabel(name)
    .replace(/^(project|مشروع|المشروع)\s+/, '')
    .trim()
}

/** Candidate drawing numbers inside free text, e.g. "RSC-AR-101", "A-101", "SD/EL/005". */
export function findDrawingNumbers(text: string): string[] {
  const s = cleanText(text)
  const out: string[] = []
  const re = /(?<![A-Za-z0-9])([A-Z][A-Z0-9]{0,7}(?:[-_./][A-Z0-9]{1,8}){1,5}|[A-Z]{1,4}\d{2,5}[A-Z]?)(?![A-Za-z0-9])/g
  let m: RegExpExecArray | null
  while ((m = re.exec(s))) {
    const tok = m[1]
    if (!/\d/.test(tok)) continue
    if (/^(REV|R|ISO|PO|TR|NO|P\.?O)[-.]?\d/i.test(tok) && !/[-_./].*[-_./]/.test(tok)) continue
    if (/^\d/.test(tok)) continue
    out.push(tok)
  }
  return out
}

export function isBlank(v: unknown): boolean {
  return cleanText(v) === ''
}

let counter = 0
export function uid(prefix = 'r'): string {
  counter += 1
  return `${prefix}_${Date.now().toString(36)}_${counter.toString(36)}_${Math.random().toString(36).slice(2, 7)}`
}
