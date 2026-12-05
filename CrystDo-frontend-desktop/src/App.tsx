import { Suspense, lazy, useCallback, useEffect, useState } from 'react'
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom'
import { StoreProvider, useStore } from './store/StoreContext'
import { DialogProvider } from './components/DialogProvider'
import { TitleBar } from './components/TitleBar'
import { Sidebar } from './components/Sidebar'
import { SearchDialog } from './components/SearchDialog'
import { BrowsePage } from './components/BrowsePage'
import { Icon } from './components/ui'

// 文档页按需加载：首页只看目录的话，不需要把阅读器一起下载下来
const DocPage = lazy(() => import('./components/DocPage'))

function Home() {
  const { data } = useStore()

  if (data.sections.length === 0) {
    return (
      <div className="flex h-full flex-col items-center justify-center text-center">
        <Icon name="book" className="mb-2 h-7 w-7 text-line2" />
        <p className="text-[12.5px] text-fg">还没有任何分区</p>
        <p className="mt-0.5 text-[11.5px] text-dim">在左边点「新建分区」开始，比如「算法」「八股」。</p>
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
    <div className="flex h-full flex-col overflow-hidden bg-bg text-fg">
      <TitleBar onOpenSearch={openSearch} />

      <div className="flex min-h-0 flex-1">
        <Sidebar />

        <main className="flex min-w-0 flex-1 flex-col bg-bg">
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/s/:sectionId" element={<BrowsePage />} />
            <Route path="/s/:sectionId/f/*" element={<BrowsePage />} />
            <Route
              path="/s/:sectionId/d/:docId"
              element={
                <Suspense
                  fallback={
                    <div className="flex h-full items-center justify-center text-[12px] text-dim">
                      正在加载文档…
                    </div>
                  }
                >
                  <DocPage />
                </Suspense>
              }
            />
            <Route
              path="*"
              element={
                <div className="flex h-full items-center justify-center text-[12px] text-dim">
                  页面不存在
                </div>
              }
            />
          </Routes>
        </main>
      </div>

      <SearchDialog open={searchOpen} onClose={() => setSearchOpen(false)} />
    </div>
  )
}

export default function App() {
  // 桌面端是 file:// 加载，必须用 HashRouter：
  // 否则刷新或深链接会去找 file:///C:/.../s/xxx 这个不存在的文件，页面直接白屏。
  return (
    <HashRouter>
      <StoreProvider>
        <DialogProvider>
          <Layout />
        </DialogProvider>
      </StoreProvider>
    </HashRouter>
  )
}
