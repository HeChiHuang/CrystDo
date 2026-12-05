import { useCallback, useEffect, useState } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { StoreProvider, useStore } from './store/StoreContext'
import { DialogProvider } from './components/DialogProvider'
import { Sidebar } from './components/Sidebar'
import { TopBar } from './components/TopBar'
import { SearchDialog } from './components/SearchDialog'
import { BrowsePage } from './components/BrowsePage'
import { DocPage } from './components/DocPage'
import { Icon } from './components/ui'

/** 首页：跳到第一个分区 */
function Home() {
  const { data } = useStore()

  if (data.sections.length === 0) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 text-center">
        <div className="mb-1 flex h-12 w-12 items-center justify-center rounded-2xl bg-surface-2 text-muted">
          <Icon name="folder" className="h-5 w-5" />
        </div>
        <p className="text-sm text-ink">还没有任何分区</p>
        <p className="text-[13px] text-muted">在左侧点「新建分区」开始，比如「算法」「八股」。</p>
      </div>
    )
  }

  return <Navigate to={`/s/${data.sections[0].id}`} replace />
}

function Layout() {
  const [searchOpen, setSearchOpen] = useState(false)

  const openSearch = useCallback(() => setSearchOpen(true), [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setSearchOpen((v) => !v)
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  return (
    <div className="flex h-full overflow-hidden bg-canvas">
      <Sidebar />

      <main className="flex min-w-0 flex-1 flex-col">
        <TopBar onOpenSearch={openSearch} />

        <div className="min-h-0 flex-1">
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/s/:sectionId" element={<BrowsePage />} />
            <Route path="/s/:sectionId/f/*" element={<BrowsePage />} />
            <Route path="/s/:sectionId/d/:docId" element={<DocPage />} />
            <Route
              path="*"
              element={
                <div className="flex h-full flex-col items-center justify-center gap-2 text-sm text-muted">
                  <p>页面不存在</p>
                </div>
              }
            />
          </Routes>
        </div>
      </main>

      <SearchDialog open={searchOpen} onClose={() => setSearchOpen(false)} />
    </div>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <StoreProvider>
        <DialogProvider>
          <Layout />
        </DialogProvider>
      </StoreProvider>
    </BrowserRouter>
  )
}
