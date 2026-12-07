import { useLocation } from 'react-router-dom'
import { useStore } from '../store/StoreContext'
import { Icon } from './ui'

/** 全局吸顶表头：左侧抽屉、中间当前分区、右侧搜索 */
export function MobileHeader({
  onOpenNav,
  onOpenSearch,
}: {
  onOpenNav: () => void
  onOpenSearch: () => void
}) {
  const { data } = useStore()
  const location = useLocation()
  const sectionId = location.pathname.match(/^\/s\/([^/]+)/)?.[1]
  const section = data.sections.find((s) => s.id === sectionId)

  return (
    <header className="pt-safe sticky top-0 z-30 border-b border-line bg-surface/95 backdrop-blur-md">
      <div className="flex h-14 items-center gap-1 px-2">
        <button
          type="button"
          onClick={onOpenNav}
          aria-label="打开分区列表"
          className="flex h-11 w-11 items-center justify-center rounded-xl text-ink-2 transition-colors active:bg-surface-2"
        >
          <Icon name="menu" className="h-5 w-5" />
        </button>

        <h1 className="min-w-0 flex-1 truncate px-1 text-[15px] font-semibold text-ink">
          {section ? (
            <>
              <span className="mr-1.5">{section.icon || '📁'}</span>
              {section.title}
            </>
          ) : (
            <span className="flex items-center gap-1.5">
              <img src="/icons/mark-64.png" alt="" className="h-5 w-5 rounded-[6px]" />
              CrystDo
            </span>
          )}
        </h1>

        <button
          type="button"
          onClick={onOpenSearch}
          aria-label="搜索文档"
          className="flex h-11 w-11 items-center justify-center rounded-xl text-ink-2 transition-colors active:bg-surface-2"
        >
          <Icon name="search" className="h-5 w-5" />
        </button>
      </div>
    </header>
  )
}
