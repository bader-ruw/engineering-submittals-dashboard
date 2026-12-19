/** Local persistence in the browser (IndexedDB). Nothing is sent to a server. */
import { openDB, type IDBPDatabase } from 'idb'
import type { ExtractedRow, ImportBatch, StoredRow } from '../types'
import { drawingKey, projectKey, uid } from './normalize'

const DB_NAME = 'submittals-dashboard'
const DB_VERSION = 1

let dbp: Promise<IDBPDatabase> | null = null
function db() {
  if (!dbp) {
    dbp = openDB(DB_NAME, DB_VERSION, {
      upgrade(d) {
        const rows = d.createObjectStore('rows', { keyPath: 'id' })
        rows.createIndex('batchId', 'batchId')
        d.createObjectStore('batches', { keyPath: 'id' })
        d.createObjectStore('meta')
      },
    })
  }
  return dbp
}

export async function loadAll(): Promise<{ rows: StoredRow[]; batches: ImportBatch[] }> {
  const d = await db()
  const [rows, batches] = await Promise.all([d.getAll('rows'), d.getAll('batches')])
  return {
    rows: (rows as StoredRow[]).sort((a, b) => a.seq - b.seq),
    batches: (batches as ImportBatch[]).sort((a, b) => a.importedAt.localeCompare(b.importedAt)),
  }
}

/** Identity of a record's content, used to avoid importing the same information twice. */
export function fingerprint(r: ExtractedRow): string {
  return [
    r.kind,
    projectKey(r.projectName),
    r.drawingNo ? drawingKey(r.drawingNo) : (r.drawingTitle ?? '').toLowerCase(),
    r.phase ?? '',
    r.revision ?? '',
    r.approvalStatus ?? '',
    r.submissionStatus ?? '',
    r.submissionDate ?? '',
    r.approvalDate ?? '',
    r.kind === 'final_approval' ? String(r.finalApprovalGranted) : '',
  ].join('|')
}

export async function commitBatch(fileName: string, fileSize: number, rows: ExtractedRow[], existing: StoredRow[]): Promise<{ batch: ImportBatch; stored: StoredRow[] }> {
  const d = await db()
  const seen = new Set(existing.map(fingerprint))
  let seq = existing.reduce((m, r) => Math.max(m, r.seq), 0)
  const batch: ImportBatch = { id: uid('b'), fileName, fileSize, importedAt: new Date().toISOString(), rowCount: 0, skippedDuplicates: 0 }
  const stored: StoredRow[] = []
  for (const r of rows) {
    const fp = fingerprint(r)
    if (seen.has(fp)) {
      batch.skippedDuplicates++
      continue
    }
    seen.add(fp)
    stored.push({ ...r, batchId: batch.id, seq: ++seq })
  }
  batch.rowCount = stored.length
  const tx = d.transaction(['rows', 'batches'], 'readwrite')
  for (const s of stored) await tx.objectStore('rows').put(s)
  await tx.objectStore('batches').put(batch)
  await tx.done
  return { batch, stored }
}

export async function deleteBatch(batchId: string): Promise<void> {
  const d = await db()
  const tx = d.transaction(['rows', 'batches'], 'readwrite')
  const keys = await tx.objectStore('rows').index('batchId').getAllKeys(batchId)
  for (const k of keys) await tx.objectStore('rows').delete(k)
  await tx.objectStore('batches').delete(batchId)
  await tx.done
}

export async function clearAll(): Promise<void> {
  const d = await db()
  const tx = d.transaction(['rows', 'batches'], 'readwrite')
  await tx.objectStore('rows').clear()
  await tx.objectStore('batches').clear()
  await tx.done
}

export interface Backup {
  app: 'engineering-submittals-dashboard'
  version: 1
  exportedAt: string
  rows: StoredRow[]
  batches: ImportBatch[]
}

export async function restoreBackup(b: Backup): Promise<void> {
  if (b?.app !== 'engineering-submittals-dashboard' || !Array.isArray(b.rows) || !Array.isArray(b.batches)) throw new Error('ملف النسخة الاحتياطية غير صالح.')
  await clearAll()
  const d = await db()
  const tx = d.transaction(['rows', 'batches'], 'readwrite')
  for (const r of b.rows) await tx.objectStore('rows').put(r)
  for (const x of b.batches) await tx.objectStore('batches').put(x)
  await tx.done
}
