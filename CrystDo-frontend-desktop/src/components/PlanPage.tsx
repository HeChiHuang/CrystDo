import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../api/client'
import type { PlanItem } from '../api/client'
import { useStore } from '../store/StoreContext'
import { Icon } from './ui'
import type { TreeNode } from '../types'

function todayKey(): string {
  const d = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

function shift(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00`)
  d.setDate(d.getDate() + days)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

function label(date: string): string {
  const d = new Date(`${date}T00:00:00`)
  const week = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][d.getDay()]
  const isToday = date === todayKey()
  return `${d.getMonth() + 1} 月 ${d.getDate()} 日 ${week}${isToday ? ' · 今天' : ''}`
}

interface DocOption {
  id: string
  title: string
  path: string
}

export default function PlanPage() {
  const { data } = useStore()
  const navigate = useNavigate()
  const [date, setDate] = useState(todayKey())
  const [items, setItems] = useState<PlanItem[]>([])
  const [title, setTitle] = useState('')
  const [docId, setDocId] = useState('')
  const [duration, setDuration] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const docs = useMemo(() => {
    const out: DocOption[] = []
    const walk = (nodes: TreeNode[], path: string[]) => {
      for (const node of nodes) {
        if (node.type === 'folder') walk(node.children, [...path, node.title])
        else out.push({ id: node.id, title: node.title, path: path.join(' / ') })
      }
    }
    for (const section of data.sections) walk(section.children, [section.title])
    return out
  }, [data.sections])

  const load = useCallback(async () => {
    try {
      const res = await api.listPlan(date)
      setItems(res.items)
      setError('')
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载失败')
    }
  }, [date])

  useEffect(() => {
    void load()
  }, [load])

  const add = async () => {
    if (!title.trim() || busy) return
    setBusy(true)
    try {
      await api.createPlan({
        plan_date: date,
        title: title.trim(),
        doc_id: docId || null,
        duration_min: duration ? Number(duration) : null,
      })
      setTitle('')
      setDuration('')
      setDocId('')
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : '添加失败')
    } finally {
      setBusy(false)
    }
  }

  const toggle = async (item: PlanItem) => {
    setItems((prev) => prev.map((p) => (p.id === item.id ? { ...p, done: !p.done } : p)))
    try {
      await api.updatePlan(item.id, { done: !item.done })
    } catch {
      void load()
    }
  }

  const remove = async (item: PlanItem) => {
    setItems((prev) => prev.filter((p) => p.id !== item.id))
    try {
      await api.deletePlan(item.id)
    } catch {
      void load()
    }
  }

  const done = items.filter((i) => i.done).length
  const percent = items.length === 0 ? 0 : Math.round((done / items.length) * 100)
  const totalMinutes = items.reduce((sum, i) => sum + (i.duration_min ?? 0), 0)

  return (
    <div className="h-full overflow-y-auto px-7 py-6">
      <div className="mx-auto max-w-[760px]">
        <div className="flex items-center gap-2">
          <h1 className="text-[17px] font-semibold text-fg">学习计划</h1>
          <span className="text-[11px] text-dim">按日期安排今天学什么</span>
        </div>

        <div className="mt-4 flex items-center gap-2">
          <button
            type="button"
            onClick={() => setDate((d) => shift(d, -1))}
            aria-label="前一天"
            className="flex h-7 w-7 items-center justify-center rounded-md border border-line text-fg2 hover:border-line2 hover:text-fg"
          >
            <Icon name="arrowLeft" className="h-3.5 w-3.5" />
          </button>
          <span className="min-w-[150px] text-center text-[12.5px] font-medium text-fg">{label(date)}</span>
          <button
            type="button"
            onClick={() => setDate((d) => shift(d, 1))}
            aria-label="后一天"
            className="flex h-7 w-7 items-center justify-center rounded-md border border-line text-fg2 hover:border-line2 hover:text-fg"
          >
            <Icon name="chevronRight" className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setDate(todayKey())}
            className="h-7 rounded-md border border-line px-2 text-[11px] text-fg2 hover:border-line2 hover:text-fg"
          >
            今天
          </button>
          <div className="ml-auto flex items-center gap-2">
            <span className="text-[10.5px] text-dim">
              {done}/{items.length} 完成
              {totalMinutes > 0 ? ` · 约 ${totalMinutes} 分钟` : ''}
            </span>
          </div>
        </div>

        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-panel3">
          <div className="h-full rounded-full bg-accent transition-all" style={{ width: `${percent}%` }} />
        </div>

        {error ? <p className="mt-3 text-[11px] text-danger">{error}</p> : null}

        <div className="mt-4 rounded-xl border border-line bg-panel p-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void add()
              }}
              placeholder="加一项计划，例如：复习 01 背包"
              className="h-8 min-w-[220px] flex-1 rounded-md border border-line bg-bg px-2.5 text-[12px] text-fg outline-none focus:border-line2"
            />
            <select
              value={docId}
              onChange={(e) => setDocId(e.target.value)}
              className="h-8 max-w-[220px] rounded-md border border-line bg-bg px-2 text-[11.5px] text-fg outline-none focus:border-line2"
            >
              <option value="">关联文档（可选）</option>
              {docs.map((doc) => (
                <option key={doc.id} value={doc.id}>
                  {doc.title}
                </option>
              ))}
            </select>
            <input
              value={duration}
              onChange={(e) => setDuration(e.target.value.replace(/[^0-9]/g, ''))}
              placeholder="分钟"
              className="h-8 w-[70px] rounded-md border border-line bg-bg px-2 text-[11.5px] text-fg outline-none focus:border-line2"
            />
            <button
              type="button"
              onClick={() => void add()}
              disabled={busy || !title.trim()}
              className="h-8 rounded-md bg-accent px-3 text-[11.5px] font-medium text-white hover:brightness-110 disabled:opacity-50"
            >
              添加
            </button>
          </div>
        </div>

        <ul className="mt-3 space-y-1.5">
          {items.length === 0 ? (
            <li className="rounded-xl border border-dashed border-line px-3 py-10 text-center text-[11.5px] text-dim">
              这一天还没有计划，从上面加一条开始
            </li>
          ) : null}
          {items.map((item) => (
            <li
              key={item.id}
              className="group flex items-center gap-2.5 rounded-lg border border-line bg-panel px-3 py-2"
            >
              <button
                type="button"
                onClick={() => void toggle(item)}
                aria-label={item.done ? '标记未完成' : '标记完成'}
                className={`flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded border text-white transition-colors ${
                  item.done ? 'border-accent bg-accent' : 'border-line2 hover:border-accent'
                }`}
              >
                {item.done ? <Icon name="check" className="h-2.5 w-2.5" strokeWidth={2.5} /> : null}
              </button>
              <span className={`min-w-0 flex-1 text-[12px] ${item.done ? 'text-dim line-through' : 'text-fg'}`}>
                {item.title}
              </span>
              {item.doc_id ? (
                <button
                  type="button"
                  onClick={() => {
                    const doc = docs.find((d) => d.id === item.doc_id)
                    if (doc) {
                      const section = data.sections.find((s) => flattenHas(s.children, item.doc_id!))
                      if (section) navigate(`/s/${section.id}/d/${item.doc_id}`)
                    }
                  }}
                  className="shrink-0 text-[10.5px] text-accent-text hover:underline"
                >
                  文档 ›
                </button>
              ) : null}
              {item.duration_min ? <span className="shrink-0 text-[10px] text-dim">{item.duration_min}m</span> : null}
              <button
                type="button"
                onClick={() => void remove(item)}
                aria-label="删除"
                className="shrink-0 text-[10.5px] text-dim opacity-0 transition-opacity group-hover:opacity-100 hover:text-danger"
              >
                删除
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}

function flattenHas(nodes: TreeNode[], docId: string): boolean {
  for (const node of nodes) {
    if (node.type === 'doc' && node.id === docId) return true
    if (node.type === 'folder' && flattenHas(node.children, docId)) return true
  }
  return false
}
