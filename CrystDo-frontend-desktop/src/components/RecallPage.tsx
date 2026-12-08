import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../api/client'
import type { RecallConfig, RecallNote, RecallQuestion } from '../api/client'
import { Icon } from './ui'

const LEVEL_STYLE: Record<string, string> = {
  P0: 'bg-danger/10 text-danger border-danger/30',
  P1: 'bg-warn/10 text-warn border-warn/30',
  P2: 'bg-panel2 text-dim border-line',
}

const MASTERY_LABEL = ['☆☆☆ 未口述', '★☆☆ 看得懂', '★★☆ 能说主干', '★★★ 扛得住追问']

export default function RecallPage() {
  const navigate = useNavigate()
  const [questions, setQuestions] = useState<RecallQuestion[]>([])
  const [config, setConfig] = useState<RecallConfig>({ depth: 2, modules: [], notes_dir: '' })
  const [module, setModule] = useState('全部')
  const [selected, setSelected] = useState<RecallQuestion | null>(null)
  const [note, setNote] = useState<RecallNote | null>(null)
  const [configOpen, setConfigOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const load = async () => {
    try {
      const [q, c] = await Promise.all([api.listRecallQuestions(), api.getRecallConfig()])
      setQuestions(q.questions)
      setConfig(c)
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载失败')
    }
  }

  useEffect(() => {
    void load()
  }, [])

  const modules = useMemo(() => ['全部', ...Array.from(new Set(questions.map((q) => q.module)))], [questions])
  const visible = useMemo(
    () => (module === '全部' ? questions : questions.filter((q) => q.module === module)),
    [questions, module],
  )
  const grouped = useMemo(() => {
    const map = new Map<string, RecallQuestion[]>()
    for (const q of visible) {
      const list = map.get(q.module) ?? []
      list.push(q)
      map.set(q.module, list)
    }
    return Array.from(map.entries())
  }, [visible])

  const openQuestion = async (q: RecallQuestion) => {
    setSelected(q)
    setNote(null)
    try {
      const res = await api.getRecallNote(q.id)
      setNote(
        res.note ?? {
          id: '',
          question_id: q.id,
          original_text: '',
          corrections: '[]',
          oral_short: '',
          oral_long: '',
          followups: '[]',
          mastery: 0,
          mastery_reason: '',
          updated_at: '',
        },
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载笔记失败')
    }
  }

  const startSession = async (mode: 'teach' | 'review') => {
    if (!selected) return
    const res = await api.createRecallSession(mode, selected.id)
    navigate(`/recall/${res.session.id}`)
  }
  const saveNote = async () => {
    if (!selected || !note || saving) return
    setSaving(true)
    try {
      const res = await api.saveRecallNote(selected.id, note)
      setNote(res.note)
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存失败')
    } finally {
      setSaving(false)
    }
  }

  const toggleModule = (name: string) => {
    const next = config.modules.includes(name)
      ? config.modules.filter((m) => m !== name)
      : [...config.modules, name]
    setConfig({ ...config, modules: next })
  }

  return (
    <div className="flex h-full min-h-0 flex-col bg-bg">
      <header className="flex h-11 shrink-0 items-center gap-3 border-b border-line px-4">
        <button
          type="button"
          onClick={() => navigate('/')}
          aria-label="返回工作台"
          className="flex h-6 w-6 items-center justify-center rounded-md text-dim hover:bg-panel2 hover:text-fg"
        >
          <Icon name="arrowLeft" className="h-4 w-4" />
        </button>
        <span className="text-[13px] font-semibold text-fg">复习</span>
        <span className="text-[10.5px] text-dim">{questions.length} 题 · 基于 Java 后端标准题库</span>
        <div className="ml-auto flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              void (async () => {
                const res = await api.createRecallSession('teach')
                navigate(`/recall/${res.session.id}`)
              })()
            }}
            className="h-7 rounded-md bg-accent px-2.5 text-[11px] font-medium text-white hover:brightness-110"
          >
            开始练习
          </button>
          <button
            type="button"
            onClick={() => setConfigOpen(true)}
            className="h-7 rounded-md border border-line px-2.5 text-[11px] text-fg2 hover:border-line2 hover:text-fg"
          >
            设置
          </button>
        </div>
      </header>

      {error ? <p className="px-4 pt-2 text-[11px] text-danger">{error}</p> : null}

      <div className="flex min-h-0 flex-1">
        <aside className="flex w-[132px] shrink-0 flex-col gap-0.5 overflow-y-auto border-r border-line p-2">
          {modules.map((name) => (
            <button
              key={name}
              type="button"
              onClick={() => setModule(name)}
              className={`truncate rounded-md px-2 py-1.5 text-left text-[11px] ${
                module === name ? 'bg-accent-soft text-accent-text' : 'text-dim hover:bg-panel2 hover:text-fg2'
              }`}
            >
              {name}
            </button>
          ))}
        </aside>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
          {grouped.map(([moduleName, list]) => (
            <section key={moduleName} className="mb-4">
              <p className="mb-1.5 text-[11px] font-semibold text-fg2">{moduleName}</p>
              <div className="space-y-1">
                {list.map((q) => (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => void openQuestion(q)}
                    className={`flex w-full items-start gap-2 rounded-md border px-2.5 py-1.5 text-left transition-colors ${
                      selected?.id === q.id ? 'border-accent/50 bg-accent-soft/40' : 'border-line/60 hover:border-line2'
                    }`}
                  >
                    <span className={`shrink-0 rounded border px-1 py-0.5 text-[9px] ${LEVEL_STYLE[q.level]}`}>{q.level}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[11.5px] text-fg">{q.code}</span>
                      <span className="mt-0.5 block truncate text-[10px] text-dim">{q.points}</span>
                    </span>
                    <span className="shrink-0 text-[10px] text-warn">
                      {'★'.repeat(q.note?.mastery ?? 0)}
                      <span className="text-dim">{'★'.repeat(3 - (q.note?.mastery ?? 0))}</span>
                    </span>
                  </button>
                ))}
              </div>
            </section>
          ))}
          {visible.length === 0 ? <p className="py-10 text-center text-[11px] text-dim">还没有题目</p> : null}
        </div>

        <aside className="w-[340px] shrink-0 overflow-y-auto border-l border-line p-3">
          {!selected || !note ? (
            <p className="text-[10.5px] leading-relaxed text-dim">左侧选一道题，这里显示题目和你的笔记。</p>
          ) : (
            <div className="space-y-2.5">
              <div>
                <p className="text-[12px] font-semibold text-fg">{selected.code}</p>
                <p className="mt-1 text-[10.5px] leading-relaxed text-fg2">{selected.points}</p>
                {selected.guide_path ? (
                  <p className="mt-1 text-[10px] text-dim">JavaGuide：{selected.guide_path}</p>
                ) : null}
                <div className="mt-2 flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => void startSession('teach')}
                    className="h-6 rounded bg-accent px-2 text-[10px] font-medium text-white hover:brightness-110"
                  >
                    练这道题
                  </button>
                  <button
                    type="button"
                    onClick={() => void startSession('review')}
                    className="h-6 rounded border border-line px-2 text-[10px] text-fg2 hover:border-line2 hover:text-fg"
                  >
                    复习
                  </button>
                </div>
              </div>

              <label className="block text-[10px] text-dim">
                掌握度
                <select
                  value={note.mastery}
                  onChange={(e) => setNote({ ...note, mastery: Number(e.target.value) })}
                  className="mt-1 h-7 w-full rounded border border-line bg-bg px-1.5 text-[11px] text-fg"
                >
                  {MASTERY_LABEL.map((label, value) => (
                    <option key={label} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block text-[10px] text-dim">
                我的原话（一字不改）
                <textarea
                  value={note.original_text}
                  onChange={(e) => setNote({ ...note, original_text: e.target.value })}
                  rows={5}
                  className="mt-1 w-full resize-y rounded border border-line bg-bg p-1.5 text-[11px] leading-5 text-fg"
                />
              </label>

              <label className="block text-[10px] text-dim">
                30 秒版
                <textarea
                  value={note.oral_short}
                  onChange={(e) => setNote({ ...note, oral_short: e.target.value })}
                  rows={3}
                  className="mt-1 w-full resize-y rounded border border-line bg-bg p-1.5 text-[11px] leading-5 text-fg"
                />
              </label>

              <label className="block text-[10px] text-dim">
                展开版
                <textarea
                  value={note.oral_long}
                  onChange={(e) => setNote({ ...note, oral_long: e.target.value })}
                  rows={6}
                  className="mt-1 w-full resize-y rounded border border-line bg-bg p-1.5 text-[11px] leading-5 text-fg"
                />
              </label>

              <button
                type="button"
                onClick={() => void saveNote()}
                disabled={saving}
                className="h-7 w-full rounded bg-accent text-[11px] font-medium text-white hover:brightness-110 disabled:opacity-50"
              >
                {saving ? '保存中…' : '保存笔记'}
              </button>
            </div>
          )}
        </aside>
      </div>

      {configOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-6">
          <div className="w-full max-w-[520px] rounded-xl border border-line bg-panel p-4">
            <p className="text-[12px] font-semibold text-fg">复习设置</p>

            <label className="mt-3 block text-[10.5px] text-dim">
              追问深度
              <select
                value={config.depth}
                onChange={(e) => setConfig({ ...config, depth: Number(e.target.value) })}
                className="mt-1 h-7 w-full rounded border border-line bg-bg px-1.5 text-[11px] text-fg"
              >
                <option value={1}>浅：每层只问一个，点到为止</option>
                <option value={2}>面试高频：问到能自圆其说（推荐）</option>
                <option value={3}>深挖：一直追到原理和取舍</option>
              </select>
            </label>

            <div className="mt-3">
              <p className="text-[10.5px] text-dim">题库范围（不选 = 全部核心模块）</p>
              <div className="mt-1 max-h-[220px] space-y-1 overflow-y-auto rounded border border-line p-2">
                {modules.filter((m) => m !== '全部').map((name) => (
                  <label key={name} className="flex items-center gap-2 text-[11px] text-fg2">
                    <input
                      type="checkbox"
                      checked={config.modules.includes(name)}
                      onChange={() => toggleModule(name)}
                    />
                    {name}
                  </label>
                ))}
              </div>
            </div>

            <div className="mt-4 flex justify-end gap-1.5">
              <button
                type="button"
                onClick={() => setConfigOpen(false)}
                className="h-7 rounded border border-line px-3 text-[11px] text-fg2 hover:border-line2"
              >
                取消
              </button>
              <button
                type="button"
                onClick={() => {
                  void (async () => {
                    await api.saveRecallConfig(config)
                    setConfigOpen(false)
                    await load()
                  })()
                }}
                className="h-7 rounded bg-accent px-3 text-[11px] font-medium text-white hover:brightness-110"
              >
                保存
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}
