import { useEffect, useState } from 'react'
import { FileUp, LayoutDashboard, ListChecks } from 'lucide-react'
import Dashboard from './pages/Dashboard'
import Register from './pages/Register'
import Upload from './pages/Upload'
import PrintReport from './components/PrintReport'
import { useData } from './state/store'

type Page = 'dashboard' | 'register' | 'upload'
const PAGES: { id: Page; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'dashboard', label: 'لوحة المؤشرات', icon: LayoutDashboard },
  { id: 'register', label: 'سجل التسليمات', icon: ListChecks },
  { id: 'upload', label: 'رفع الملفات', icon: FileUp },
]

function pageFromHash(): Page {
  const h = window.location.hash.replace('#/', '').replace('#', '')
  return (PAGES.find((p) => p.id === h)?.id ?? 'dashboard') as Page
}

export default function App() {
  const [page, setPage] = useState<Page>(pageFromHash)
  const { loading, rows } = useData()

  useEffect(() => {
    const on = () => setPage(pageFromHash())
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])

  const go = (p: Page) => {
    window.location.hash = `/${p}`
    setPage(p)
  }

  return (
    <>
      <div className="no-print min-h-screen">
        <header className="border-b border-brand-800 bg-brand-700 text-white">
          <div className="mx-auto flex max-w-[1400px] flex-wrap items-center justify-between gap-3 px-6 py-3">
            <div className="flex items-center gap-3">
              <div className="grid size-10 place-items-center rounded-lg bg-white/10 ring-1 ring-white/20">
                <ListChecks className="size-5" />
              </div>
              <div>
                <h1 className="text-lg font-semibold leading-tight">متابعة تسليمات واعتمادات المخططات الهندسية</h1>
                <p className="text-xs text-white/70">Engineering Submittals Dashboard — Design · Shop · As-Built</p>
              </div>
            </div>
            <nav className="flex gap-1 rounded-lg bg-white/10 p-1" aria-label="الصفحات">
              {PAGES.map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  onClick={() => go(id)}
                  aria-current={page === id ? 'page' : undefined}
                  className={`flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-sm font-medium transition-colors ${page === id ? 'bg-white text-brand-700' : 'text-white/85 hover:bg-white/10'}`}
                >
                  <Icon className="size-4" />
                  {label}
                </button>
              ))}
            </nav>
          </div>
        </header>
        <main className="mx-auto max-w-[1400px] px-6 py-6">
          {loading ? (
            <p className="py-20 text-center text-ink-2">جارٍ تحميل البيانات المحفوظة…</p>
          ) : page === 'dashboard' ? (
            <Dashboard onUpload={() => go('upload')} onRegister={() => go('register')} />
          ) : page === 'register' ? (
            <Register onUpload={() => go('upload')} />
          ) : (
            <Upload onDone={() => go('dashboard')} />
          )}
        </main>
        <footer className="mx-auto max-w-[1400px] px-6 pb-6 text-xs text-ink-2">
          تتم معالجة الملفات وحفظ البيانات داخل هذا المتصفح فقط — لا تُرسل أي بيانات إلى خوادم خارجية. عدد السجلات المحفوظة: <span className="tabular">{rows.length}</span>
        </footer>
      </div>
      <PrintReport />
    </>
  )
}
