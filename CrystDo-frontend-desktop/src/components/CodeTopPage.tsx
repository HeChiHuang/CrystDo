import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ComponentType } from 'react'
import { api } from '../api/client'
import type { CodeTopQuestion, MasteryMark, MasteryStatus } from '../api/client'
import { Icon } from './ui'
import { cn } from '../lib/cn'

/** Electron 的 <webview>：普通浏览器里这个标签不会升级，靠 window.hl 判断 */
const WebView = 'webview' as unknown as ComponentType<{
  src?: string
  partition?: string
  className?: string
}>

const CODE_TOP_URL = 'https://codetop.cc/home'

const STATUS_LIST: { value: MasteryStatus; label: string; tone: string; dot: string }[] = [
  { value: 'todo', label: '未开始', tone: 'text-dim', dot: 'bg-dim' },
  { value: 'learning', label: '在学', tone: 'text-accent-text', dot: 'bg-accent' },
  { value: 'review', label: '待复习', tone: 'text-warn', dot: 'bg-warn' },
  { value: 'mastered', label: '已掌握', tone: 'text-ok', dot: 'bg-ok' },
]

const STATUS_LABEL = Object.fromEntries(STATUS_LIST.map((s) => [s.value, s.label])) as Record<MasteryStatus, string>

function levelLabel(level: number): string {
  return level === 1 ? '简单' : level === 3 ? '困难' : level === 2 ? '中等' : '—'
}

function levelTone(level: number): string {
  return level === 1 ? 'text-ok' : level === 3 ? 'text-danger' : 'text-warn'
}

/** 题源只给格式不一的题号（"146" / "补充题4"），统一成短标签 */
function noLabel(no: string): string {
  return no.startsWith('补充题') ? no : `#${no}`
}

export default function CodeTopPage() {
  const inElectron = typeof window !== 'undefined' && Boolean(window.hl)

  const [marks, setMarks] = useState<MasteryMark[]>([])
  const [loading, setLoading] = useState(true)
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<CodeTopQuestion[]>([])
  const [searching, setSearching] = useState(false)
  const [error, setError] = useState('')
  const [filter, setFilter] = useState<'all' | MasteryStatus>('all')

  const searchSeq = useRef(0)

  const loadMarks = useCallback(async () => {
    setLoading(true)
    try {
      const { marks: list } = await api.listMastery()
      setMarks(list)
      setError('')
    } catch (err) {
      setError(err instanceof Error ? err.message : '载入我的题失败')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadMarks()
  }, [loadMarks])

  // 输入防抖：每敲一个字就搜一次太快，题源会被限流
  useEffect(() => {
    const text = query.trim()
    if (!text) {
      setResults([])
      setSearching(false)
      return
    }
    const seq = ++searchSeq.current
    setSearching(true)
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const { questions } = await api.searchCodeTop(text)
          if (seq !== searchSeq.current) return
          setResults(questions)
          setError('')
        } catch (err) {
          if (seq !== searchSeq.current) return
          setResults([])
          setError(err instanceof Error ? err.message : '题源暂时连不上')
        } finally {
          if (seq === searchSeq.current) setSearching(false)
        }
      })()
    }, 350)
    return () => window.clearTimeout(timer)
  }, [query])

  const marked = useMemo(() => new Set(marks.map((m) => m.question_id)), [marks])

  const visible = useMemo(
    () => (filter === 'all' ? marks : marks.filter((m) => m.mastery === filter)),
    [marks, filter],
  )

  const counts = useMemo(() => {
    const out: Record<string, number> = { all: marks.length }
    for (const m of marks) out[m.mastery] = (out[m.mastery] ?? 0) + 1
    return out
  }, [marks])

  const addQuestion = async (q: CodeTopQuestion) => {
    try {
      const { mark } = await api.putMastery(q.question_id, {
        leetcode_no: q.leetcode_no || String(q.question_id),
        title: q.title,
        difficulty: q.level,
        mastery: 'todo',
      })
      setMarks((prev) => [mark, ...prev.filter((m) => m.question_id !== mark.question_id)])
      setError('')
    } catch (err) {
      setError(err instanceof Error ? err.message : '加入我的题失败')
    }
  }

  const changeStatus = async (mark: MasteryMark, next: MasteryStatus) => {
    const before = mark.mastery
    setMarks((prev) => prev.map((m) => (m.question_id === mark.question_id ? { ...m, mastery: next } : m)))
    try {
      await api.putMastery(mark.question_id, {
        leetcode_no: mark.leetcode_no,
        title: mark.title,
        difficulty: mark.difficulty,
        mastery: next,
      })
    } catch (err) {
      setMarks((prev) => prev.map((m) => (m.question_id === mark.question_id ? { ...m, mastery: before } : m)))
      setError(err instanceof Error ? err.message : '标记没存上')
    }
  }

  const removeMark = async (mark: MasteryMark) => {
    setMarks((prev) => prev.filter((m) => m.question_id !== mark.question_id))
    try {
      await api.deleteMastery(mark.question_id)
    } catch (err) {
      await loadMarks()
      setError(err instanceof Error ? err.message : '删除失败')
    }
  }

  const openExternal = () => {
    if (window.hl) window.hl.openExternal(CODE_TOP_URL)
    else window.open(CODE_TOP_URL, '_blank', 'noopener')
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex shrink-0 items-center gap-2.5 border-b border-line/80 px-4 py-2">
        <span className="text-[13px] font-semibold text-fg">CodeTop</span>
        <span className="text-[11px] text-dim">高频题 · 来源 codetop.cc</span>
        <div className="ml-auto flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => void loadMarks()}
            className="flex items-center gap-1 rounded-md px-2 py-1 text-[11px] text-dim transition-colors hover:bg-panel2 hover:text-fg"
          >
            <Icon name="refresh" className="h-3 w-3" />
            刷新
          </button>
          <button
            type="button"
            onClick={openExternal}
            className="flex items-center gap-1 rounded-md border border-line px-2 py-1 text-[11px] text-fg2 transition-colors hover:border-line2 hover:text-fg"
          >
            在浏览器打开
          </button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        {/* 左：原站。第三方内容，不给它任何本地能力（见 electron/main.js） */}
        <div className="relative min-w-0 flex-1 bg-panel2">
          {inElectron ? (
            // partition 必须排在 src 前面：src 一旦触发导航，改 partition 就会抛错
            <WebView partition="persist:codetop" src={CODE_TOP_URL} className="h-full w-full border-0" />
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-3 px-8 text-center">
              <p className="text-[12.5px] text-fg2">浏览器版没法内嵌第三方站点</p>
              <p className="max-w-[340px] text-[11px] leading-relaxed text-dim">
                右侧的「我的题」照常可用。要在应用里直接刷题，请用桌面客户端打开。
              </p>
              <button
                type="button"
                onClick={openExternal}
                className="rounded-md bg-accent px-3 py-1.5 text-[11.5px] text-white"
              >
                去 CodeTop
              </button>
            </div>
          )}
        </div>

        {/* 右：我的题 */}
        <aside className="flex w-[302px] shrink-0 flex-col border-l border-line/80 bg-panel/70">
          <div className="border-b border-line/80 px-3 py-2.5">
            <div className="flex items-center gap-1.5 rounded-md border border-line bg-panel2 px-2 py-1.5 focus-within:border-accent/60">
              <Icon name="search" className="h-3.5 w-3.5 shrink-0 text-dim" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="搜题名，加进我的题"
                className="min-w-0 flex-1 bg-transparent text-[11.5px] text-fg outline-none placeholder:text-dim"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="清空"
                  className="text-dim hover:text-fg"
                >
                  <Icon name="x" className="h-3 w-3" />
                </button>
              )}
            </div>

            {/* 搜索结果 */}
            {(searching || results.length > 0) && query.trim() && (
              <div className="mt-1.5 max-h-64 overflow-y-auto rounded-md border border-line bg-panel">
                {searching && results.length === 0 ? (
                  <p className="px-2.5 py-2 text-[11px] text-dim">搜索中…</p>
                ) : (
                  results.map((q) => {
                    const added = marked.has(q.question_id)
                    return (
                      <div
                        key={q.question_id}
                        className="flex items-center gap-2 border-b border-line/60 px-2.5 py-1.5 last:border-b-0"
                      >
                        <span className="w-11 shrink-0 text-[10.5px] text-dim">{noLabel(q.leetcode_no)}</span>
                        <span className="min-w-0 flex-1 truncate text-[11.5px] text-fg" title={q.title}>
                          {q.title}
                        </span>
                        <span className={cn('shrink-0 text-[10px]', levelTone(q.level))}>{levelLabel(q.level)}</span>
                        <button
                          type="button"
                          disabled={added}
                          onClick={() => void addQuestion(q)}
                          className={cn(
                            'shrink-0 rounded px-1.5 py-0.5 text-[10.5px]',
                            added
                              ? 'text-dim'
                              : 'bg-accent-soft text-accent-text hover:bg-accent/20',
                          )}
                        >
                          {added ? '已加' : '加入'}
                        </button>
                      </div>
                    )
                  })
                )}
              </div>
            )}
          </div>

          {/* 筛选 */}
          <div className="flex flex-wrap items-center gap-1 border-b border-line/80 px-2.5 py-1.5">
            {(['all', ...STATUS_LIST.map((s) => s.value)] as const).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={cn(
                  'rounded-full px-2 py-0.5 text-[10.5px] transition-colors',
                  filter === key ? 'bg-accent-soft text-accent-text' : 'text-dim hover:text-fg',
                )}
              >
                {key === 'all' ? '全部' : STATUS_LABEL[key]}
                <span className="ml-1 opacity-60">{counts[key] ?? 0}</span>
              </button>
            ))}
          </div>

          {error && (
            <p className="border-b border-line/80 bg-danger-soft px-3 py-1.5 text-[10.5px] leading-relaxed text-danger">
              {error}
            </p>
          )}

          {/* 列表 */}
          <div className="min-h-0 flex-1 overflow-y-auto px-1.5 py-1.5">
            {loading ? (
              <p className="px-2 py-3 text-[11px] text-dim">载入中…</p>
            ) : visible.length === 0 ? (
              <p className="px-2 py-3 text-[11px] leading-relaxed text-dim">
                {marks.length === 0
                  ? '还没有标记的题。上面搜一道，加进来就能记掌握度。'
                  : '这个状态下暂时没有题。'}
              </p>
            ) : (
              visible.map((mark) => (
                <div
                  key={mark.question_id}
                  className="group flex items-start gap-1.5 rounded-md px-1.5 py-1.5 transition-colors hover:bg-panel2"
                >
                  <span className="mt-0.5 w-11 shrink-0 text-[10.5px] text-dim">{noLabel(mark.leetcode_no)}</span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[11.5px] text-fg" title={mark.title}>
                      {mark.title}
                    </div>
                    <div className="mt-1 flex items-center gap-1.5">
                      <select
                        value={mark.mastery}
                        onChange={(e) => void changeStatus(mark, e.target.value as MasteryStatus)}
                        className={cn(
                          'cursor-pointer rounded border border-line bg-panel px-1 py-0.5 text-[10.5px] outline-none',
                          STATUS_LIST.find((s) => s.value === mark.mastery)?.tone,
                        )}
                      >
                        {STATUS_LIST.map((s) => (
                          <option key={s.value} value={s.value}>
                            {s.label}
                          </option>
                        ))}
                      </select>
                      <span className={cn('text-[10px]', levelTone(mark.difficulty))}>
                        {levelLabel(mark.difficulty)}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void removeMark(mark)}
                    aria-label="移除"
                    title="从我的题里移除"
                    className="mt-0.5 shrink-0 text-dim opacity-0 transition-opacity group-hover:opacity-100 hover:text-danger"
                  >
                    <Icon name="trash" className="h-3 w-3" />
                  </button>
                </div>
              ))
            )}
          </div>

          <p className="border-t border-line/80 px-3 py-2 text-[10px] leading-relaxed text-dim">
            掌握度只存在你自己的库里；CodeTop 那边的标记是它账号体系的东西，两边不同步。
          </p>
        </aside>
      </div>
    </div>
  )
}
