import { Suspense, lazy, useCallback, useEffect, useState } from 'react'
import { HashRouter, Route, Routes } from 'react-router-dom'
import { StoreProvider } from './store/StoreContext'
import { DialogProvider } from './components/DialogProvider'
import { TitleBar } from './components/TitleBar'
import { SyncBar } from './components/SyncBar'
import { CoolBackground } from './components/CoolBackground'
import { applyFx, getFxLevel } from './lib/fx'
import { Sidebar } from './components/Sidebar'
import { SearchDialog } from './components/SearchDialog'
import { BrowsePage } from './components/BrowsePage'
import { Dashboard } from './components/Dashboard'
import PlanPage from './components/PlanPage'
import ResumePage from './components/ResumePage'
import ResumeSpike from './components/ResumeSpike'
import { WelcomeToast } from './components/WelcomeToast'

// 文档页按需加载：首页只看目录的话，不需要把阅读器一起下载下来
const DocPage = lazy(() => import('./components/DocPage'))
const InterviewPage = lazy(() => import('./components/InterviewPage'))
const InterviewHome = lazy(() => import('./components/InterviewHome'))
const RecallPage = lazy(() => import('./components/RecallPage'))
const RecallSessionPage = lazy(() => import('./components/RecallSessionPage'))
const CodeTopPage = lazy(() => import('./components/CodeTopPage'))

function Layout() {
  const [searchOpen, setSearchOpen] = useState(false)
  const [sidebarOpen, setSidebarOpen] = useState(() => localStorage.getItem('crystdo.sidebar.collapsed') !== '1')

  const toggleSidebar = useCallback(() => {
    setSidebarOpen((prev) => {
      const next = !prev
      localStorage.setItem('crystdo.sidebar.collapsed', next ? '0' : '1')
      return next
    })
  }, [])

  const openSearch = useCallback(() => setSearchOpen(true), [])

  useEffect(() => {
    applyFx(getFxLevel())
  }, [])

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
    <div className="relative flex h-full flex-col overflow-hidden bg-bg text-fg">
      <CoolBackground />

      <div className="relative z-10 flex min-h-0 flex-1 flex-col">
        <TitleBar onOpenSearch={openSearch} sidebarOpen={sidebarOpen} onToggleSidebar={toggleSidebar} />
        <SyncBar />

        <div className="flex min-h-0 flex-1">
          {sidebarOpen ? <Sidebar onCollapse={toggleSidebar} /> : null}

          <main className="flex min-w-0 flex-1 flex-col">
            <Routes>
              <Route path="/" element={<Dashboard />} />
            <Route path="/plan" element={<PlanPage />} />
            <Route path="/resume" element={<ResumePage />} />
            <Route path="/resume/:id" element={<ResumePage />} />
            <Route path="/resume-spike" element={<ResumeSpike />} />
            <Route
              path="/codetop"
              element={
                <Suspense
                  fallback={
                    <div className="flex h-full items-center justify-center text-[12px] text-dim">正在打开题源…</div>
                  }
                >
                  <CodeTopPage />
                </Suspense>
              }
            />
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
                path="/recall/:id"
                element={
                  <Suspense fallback={null}>
                    <RecallSessionPage />
                  </Suspense>
                }
              />
              <Route
                path="/recall"
                element={
                  <Suspense fallback={null}>
                    <RecallPage />
                  </Suspense>
                }
              />
              <Route
                path="/interview"
                element={
                  <Suspense fallback={null}>
                    <InterviewHome />
                  </Suspense>
                }
              />
              <Route
                path="/interview/:id"
                element={
                  <Suspense
                    fallback={
                      <div className="flex h-full items-center justify-center text-[12px] text-dim">
                        正在打开面试…
                      </div>
                    }
                  >
                    <InterviewPage />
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
        <WelcomeToast />
      </div>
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
