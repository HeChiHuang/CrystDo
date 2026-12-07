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
 * 手机上是整屏的搜索页；键盘上的上下键、回车仍然可用（接蓝牙键盘或电脑上调试时）。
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
      return [...all].sort((a, b) => b.doc.updatedAt - a.doc.updatedAt).slice(0, 20)
    }
    return all
      .filter(({ doc }) => {
        if (doc.title.toLowerCase().includes(q)) return true
        return doc.tags.some((t) => t.toLowerCase().includes(q))
      })
      .sort((a, b) => b.doc.updatedAt - a.doc.updatedAt)
      .slice(0, 30)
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
    <div className="fixed inset-0 z-50 flex flex-col bg-canvas">
      <div className="pt-safe shrink-0 border-b border-line bg-surface">
        <div className="flex h-14 items-center gap-2 px-3">
          <Icon name="search" className="h-4 w-4 shrink-0 text-muted" />
          <input
            autoFocus
            type="search"
            enterKeyHint="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索标题或标签"
            className="h-full min-w-0 flex-1 bg-transparent text-[16px] text-ink outline-none placeholder:text-muted/70"
          />
          <button
            type="button"
            onClick={onClose}
            className="h-9 shrink-0 rounded-lg px-2 text-[14px] text-accent-ink active:bg-surface-2"
          >
            取消
          </button>
        </div>
      </div>

      <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto p-2">
        {results.length === 0 && (
          <p className="px-3 py-10 text-center text-[13px] text-muted">没有匹配的文档</p>
        )}

        {results.map(({ doc, section, folders }, index) => {
          const active = index === cursor
          return (
            <button
              key={doc.id}
              type="button"
              data-index={index}
              onClick={() => {
                navigate(`/s/${section.id}/d/${doc.id}`)
                onClose()
              }}
              onFocus={() => setCursor(index)}
              className={cn(
                'flex min-h-[56px] w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors',
                active ? 'bg-accent-soft' : 'active:bg-surface-2',
              )}
            >
              <span className="text-lg leading-none">{section.icon || '📁'}</span>
              <div className="min-w-0 flex-1">
                <div className="truncate text-[15px] text-ink">{doc.title}</div>
                <div className="truncate text-[11.5px] text-muted">
                  {[section.title, ...folders.map((f) => f.title)].join(' / ')}
                  {doc.tags.length > 0 && ` · ${doc.tags.join(' · ')}`}
                </div>
              </div>
              <span className="shrink-0 text-[11px] text-muted">{relativeTime(doc.updatedAt)}</span>
            </button>
          )
        })}
      </div>

      <div className="pb-safe shrink-0 border-t border-line bg-surface px-4 py-2.5 text-[11px] text-muted">
        {query.trim() ? `${results.length} 条结果` : '最近更新'}
      </div>
    </div>,
    document.body,
  )
}
