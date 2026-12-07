import { Suspense, lazy, useEffect, useState } from 'react'
import { HashRouter, Navigate, Route, Routes, useLocation, useMatch } from 'react-router-dom'
import { StoreProvider, useStore } from './store/StoreContext'
import { DialogProvider } from './components/DialogProvider'
import { MobileHeader } from './components/MobileHeader'
import { SideDrawer } from './components/SideDrawer'
import { SearchDialog } from './components/SearchDialog'
import { BrowsePage } from './components/BrowsePage'
import { Icon } from './components/ui'

// 阅读页带着 react-markdown（200KB 上下），首屏用不到，按需加载
const DocPage = lazy(() => import('./components/DocPage').then((m) => ({ default: m.DocPage })))

function Home() {
  const { data } = useStore()

  if (data.sections.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center px-8 pt-32 text-center">
        <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-surface-2 text-muted">
          <Icon name="folder" className="h-5 w-5" />
        </div>
        <p className="text-sm text-ink">还没有任何分区</p>
        <p className="mt-1 text-[13px] leading-relaxed text-muted">
          点左上角「☰」打开分区列表，新建一个开始。
        </p>
      </div>
    )
  }

  return <Navigate to={`/s/${data.sections[0].id}`} replace />
}

function Layout() {
  const [navOpen, setNavOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const location = useLocation()
  // 阅读页有自己的返回栏，这里就不再叠一条全局表头
  const onDoc = useMatch('/s/:sectionId/d/:docId')

  // 换页面时收起抽屉
  useEffect(() => {
    setNavOpen(false)
  }, [location.pathname])

  // 抽屉/搜索打开时锁住背后页面的滚动
  useEffect(() => {
    const locked = navOpen || searchOpen
    document.body.style.overflow = locked ? 'hidden' : ''
    return () => {
      document.body.style.overflow = ''
    }
  }, [navOpen, searchOpen])

  return (
    <div className="flex min-h-dvh flex-col bg-canvas">
      {!onDoc && (
        <MobileHeader onOpenNav={() => setNavOpen(true)} onOpenSearch={() => setSearchOpen(true)} />
      )}

      <main className="min-w-0 flex-1">
        <Suspense
          fallback={
            <div className="flex items-center justify-center pt-32 text-[13px] text-muted">正在加载…</div>
          }
        >
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/s/:sectionId" element={<BrowsePage />} />
            <Route path="/s/:sectionId/f/*" element={<BrowsePage />} />
            <Route path="/s/:sectionId/d/:docId" element={<DocPage />} />
            <Route
              path="*"
              element={
                <div className="flex flex-col items-center justify-center pt-32 text-[13px] text-muted">
                  页面不存在
                </div>
              }
            />
          </Routes>
        </Suspense>
      </main>

      <SideDrawer open={navOpen} onClose={() => setNavOpen(false)} />
      <SearchDialog open={searchOpen} onClose={() => setSearchOpen(false)} />
    </div>
  )
}

export default function App() {
  // 用 HashRouter：静态托管（Vercel / 局域网 / Tailscale）都不需要配 rewrite，
  // 装到主屏后直接从缓存打开也不会 404。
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
