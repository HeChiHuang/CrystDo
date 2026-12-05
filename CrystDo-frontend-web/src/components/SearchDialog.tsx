import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/StoreContext'
import { flattenDocs } from '../lib/tree'
import { relativeTime } from '../lib/format'
import { Icon } from './ui'
import { cn } from '../lib/cn'

/**
 * 全局搜索（标题 + 标签）。
 * 做成命令面板的样子：⌘K 打开，上下键选，回车跳转。
 */
export function SearchDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { data } = useStore()
  const navigate = useNavigate()
  const [query, setQuery] = useState('')
  const [cursor, setCursor] = useState(0)
  const listRef = useRef<HTMLDivElement>(null)

  const all = useMemo(() => flattenDocs(data.sections), [data.sections])

  const results = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) {
      return [...all].sort((a, b) => b.doc.updatedAt - a.doc.updatedAt).slice(0, 7)
    }
    return all
      .filter(({ doc }) => {
        if (doc.title.toLowerCase().includes(q)) return true
        return doc.tags.some((t) => t.toLowerCase().includes(q))
      })
      .sort((a, b) => b.doc.updatedAt - a.doc.updatedAt)
      .slice(0, 20)
  }, [all, query])

  useEffect(() => {
    if (!open) {
      setQuery('')
      setCursor(0)
    }
  }, [open])

  useEffect(() => {
    setCursor(0)
  }, [query])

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
    const el = listRef.current?.querySelector<HTMLElement>(`[data-index="${cursor}"]`)
    el?.scrollIntoView({ block: 'nearest' })
  }, [cursor, results])

  if (!open) return null

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/45 p-4 pt-[10vh] backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="w-full max-w-[620px] overflow-hidden rounded-2xl border border-line bg-surface shadow-[var(--hl-shadow)]">
        <div className="flex items-center gap-2.5 border-b border-line px-4 py-3">
          <Icon name="search" className="h-4 w-4 text-muted" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索文档标题或标签…"
            className="flex-1 bg-transparent text-sm text-ink outline-none placeholder:text-muted/70"
          />
          <kbd className="rounded border border-line bg-surface-2 px-1.5 py-0.5 text-[10px] text-muted">ESC</kbd>
        </div>

        <div ref={listRef} className="max-h-[52vh] overflow-y-auto p-1.5">
          {results.length === 0 && (
            <p className="px-3 py-8 text-center text-sm text-muted">没有匹配的文档</p>
          )}

          {results.map(({ doc, section, folders }, index) => {
            const active = index === cursor
            return (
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
                  'flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left transition-colors',
                  active ? 'bg-accent-soft' : 'hover:bg-surface-2',
                )}
              >
                <span className="text-base leading-none">{section.icon || '📁'}</span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm text-ink">{doc.title}</div>
                  <div className="truncate text-[11px] text-muted">
                    {[section.title, ...folders.map((f) => f.title)].join(' / ')}
                    {doc.tags.length > 0 && ` · ${doc.tags.join(' · ')}`}
                  </div>
                </div>
                <span className="shrink-0 text-[11px] text-muted">{relativeTime(doc.updatedAt)}</span>
              </button>
            )
          })}
        </div>

        <div className="flex items-center gap-4 border-t border-line px-4 py-2 text-[11px] text-muted">
          <span>↑↓ 选择</span>
          <span>⏎ 打开</span>
          <span className="ml-auto">{query.trim() ? `${results.length} 条结果` : '最近更新'}</span>
        </div>
      </div>
    </div>,
    document.body,
  )
}
