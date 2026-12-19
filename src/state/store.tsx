import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { applyFilters, deriveDrawings, deriveFinalApprovals, EMPTY_FILTERS } from '../lib/derive'
import * as store from '../lib/db'
import type { Drawing, ExtractedRow, Filters, ImportBatch, ProjectFinalApproval, StoredRow } from '../types'

interface DataState {
  loading: boolean
  rows: StoredRow[]
  batches: ImportBatch[]
  drawings: Drawing[]
  filtered: Drawing[]
  finals: ProjectFinalApproval[]
  filters: Filters
  setFilters: (f: Filters) => void
  commit: (fileName: string, fileSize: number, rows: ExtractedRow[]) => Promise<ImportBatch>
  removeBatch: (id: string) => Promise<void>
  clear: () => Promise<void>
  restore: (b: store.Backup) => Promise<void>
}

const Ctx = createContext<DataState | null>(null)

export function DataProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true)
  const [rows, setRows] = useState<StoredRow[]>([])
  const [batches, setBatches] = useState<ImportBatch[]>([])
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS)

  const reload = useCallback(async () => {
    const all = await store.loadAll()
    setRows(all.rows)
    setBatches(all.batches)
  }, [])

  useEffect(() => {
    reload().finally(() => setLoading(false))
  }, [reload])

  const drawings = useMemo(() => deriveDrawings(rows), [rows])
  const finals = useMemo(() => deriveFinalApprovals(rows), [rows])
  const filtered = useMemo(() => applyFilters(drawings, filters), [drawings, filters])

  const value: DataState = {
    loading,
    rows,
    batches,
    drawings,
    filtered,
    finals,
    filters,
    setFilters,
    commit: async (fileName, fileSize, newRows) => {
      const { batch } = await store.commitBatch(fileName, fileSize, newRows, rows)
      await reload()
      return batch
    },
    removeBatch: async (id) => {
      await store.deleteBatch(id)
      await reload()
    },
    clear: async () => {
      await store.clearAll()
      setFilters(EMPTY_FILTERS)
      await reload()
    },
    restore: async (b) => {
      await store.restoreBackup(b)
      setFilters(EMPTY_FILTERS)
      await reload()
    },
  }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useData(): DataState {
  const v = useContext(Ctx)
  if (!v) throw new Error('DataProvider missing')
  return v
}
