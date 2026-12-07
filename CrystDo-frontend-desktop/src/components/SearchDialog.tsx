import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/StoreContext'
import { flattenDocs } from '../lib/tree'
import { relativeTime } from '../lib/format'
import { Icon } from './ui'
import { cn } from '../lib/cn'

/** 全局搜索（标题 + 标签），⌘/Ctrl + K 打开 */
export function SearchDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { data } = useStore()
  const navigate = useNavigate()
  const [query, setQuery] = useState('')
  const [cursor, setCursor] = useState(0)
  const listRef = useRef<HTMLDivElement>(null)

  const all = useMemo(() => flattenDocs(data.sections), [data.sections])

  // 输入优先：过滤是「非紧急更新」，用 deferred 值让按键先上屏（rerender-use-deferred-value）
  const deferredQuery = useDeferredValue(query)

  const results = useMemo(() => {
    const q = deferredQuery.trim().toLowerCase()
    const byRecent = (a: { doc: { updatedAt: number } }, b: { doc: { updatedAt: number } }) =>
      b.doc.updatedAt - a.doc.updatedAt

    if (!q) return all.toSorted(byRecent).slice(0, 8)

    return all
      .filter(({ doc }) => doc.title.toLowerCase().includes(q) || doc.tags.some((t) => t.toLowerCase().includes(q)))
      .toSorted(byRecent)
      .slice(0, 20)
  }, [all, deferredQuery])

  useEffect(() => {
    if (!open) {
      setQuery('')
      setCursor(0)
    }
  }, [open])

  useEffect(() => setCursor(0), [query])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onClose()
      } else if (e.key === 'ArrowDown') {
        e.preventDefault()
        setCursor((c) => Math.min(c + 1, results.length - 1))
      } else if (e.key === 'ArrowUp') {
        e.preventDefault()
        setCursor((c) => Math.max(c - 1, 0))
      } else if (e.key === 'Enter') {
        e.preventDefault()
        const hit = results[cursor]
        if (hit) {
          navigate(`/s/${hit.section.id}/d/${hit.doc.id}`)
          onClose()
        }
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, results, cursor, navigate, onClose])

  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-index="${cursor}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [cursor, results])

  if (!open) return null

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/45 p-4 pt-[9vh]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="w-full max-w-[540px] overflow-hidden rounded-lg border border-line/70 bg-panel/85 shadow-[var(--hl-shadow)] backdrop-blur-2xl">
        <div className="flex items-center gap-2 border-b border-line px-3">
          <Icon name="search" className="h-3.5 w-3.5 text-dim" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索标题或标签…"
            className="h-9 flex-1 bg-transparent text-[12.5px] text-fg outline-none placeholder:text-dim"
          />
          <kbd className="rounded border border-line px-1 text-[10px] text-dim">Esc</kbd>
        </div>

        <div ref={listRef} className="max-h-[46vh] overflow-y-auto p-1">
          {results.length === 0 && <p className="py-6 text-center text-[12px] text-dim">没有匹配的文档</p>}

          {results.map(({ doc, section, folders }, index) => (
            <button
              key={doc.id}
              type="button"
              data-index={index}
              onMouseEnter={() => setCursor(index)}
              onClick={() => {
                navigate(`/s/${section.id}/d/${doc.id}`)
                onClose()
              }}
              className={cn(
                'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left transition-colors',
                index === cursor ? 'bg-accent-soft' : 'hover:bg-panel2',
              )}
            >
              <span className="w-3.5 shrink-0 text-center text-[11px]">{section.icon || '📁'}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[12.5px] text-fg">{doc.title}</span>
                <span className="block truncate text-[10.5px] text-dim">
                  {[section.title, ...folders.map((f) => f.title)].join(' / ')}
                  {doc.tags.length > 0 && ` · ${doc.tags.join(' · ')}`}
                </span>
              </span>
              <span className="shrink-0 text-[10.5px] text-dim">{relativeTime(doc.updatedAt)}</span>
            </button>
          ))}
        </div>

        <div className="flex items-center gap-3 border-t border-line px-3 py-1.5 text-[10.5px] text-dim">
          <span>↑↓ 选择</span>
          <span>⏎ 打开</span>
          <span className="ml-auto">{query.trim() ? `${results.length} 条结果` : '最近更新'}</span>
        </div>
      </div>
    </div>,
    document.body,
  )
}
