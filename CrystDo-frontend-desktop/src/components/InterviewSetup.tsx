import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../api/client'
import type { InterviewStyle, ResumeNote } from '../api/client'
import { useStore } from '../store/StoreContext'
import type { TreeNode } from '../types'
import { Icon } from './ui'

const DIFFICULTIES = [
  { value: 'standard', label: '标准' },
  { value: 'basic', label: '基础' },
  { value: 'advanced', label: '进阶' },
  { value: 'hard', label: '拷打' },
]

function countDocs(nodes: TreeNode[]): number {
  return nodes.reduce((sum, node) => sum + (node.type === 'folder' ? countDocs(node.children) : 1), 0)
}

function DocTree({
  nodes,
  depth,
  docIds,
  onToggle,
}: {
  nodes: TreeNode[]
  depth: number
  docIds: string[]
  onToggle: (id: string) => void
}) {
  return (
    <>
      {nodes.map((node) =>
        node.type === 'folder' ? (
          <details key={node.id} open>
            <summary
              className="flex cursor-pointer list-none items-center gap-1 py-1 pr-2.5 text-[11px] text-fg2 hover:bg-panel2"
              style={{ paddingLeft: 8 + depth * 12 }}
            >
              <Icon name="chevronDown" className="h-2.5 w-2.5 shrink-0 text-dim" />
              <span className="truncate">{node.title}</span>
              <span className="ml-auto text-[9.5px] text-dim">{countDocs(node.children)}</span>
            </summary>
            <DocTree nodes={node.children} depth={depth + 1} docIds={docIds} onToggle={onToggle} />
          </details>
        ) : (
          <label
            key={node.id}
            className="flex cursor-pointer items-center gap-2 border-b border-line/40 py-1 pr-2.5 last:border-b-0 hover:bg-panel2"
            style={{ paddingLeft: 8 + depth * 12 }}
          >
            <input type="checkbox" checked={docIds.includes(node.id)} onChange={() => onToggle(node.id)} />
            <span className="min-w-0 flex-1 truncate text-[11px] text-fg">{node.title}</span>
          </label>
        ),
      )}
    </>
  )
}
export function InterviewSetup({
  presetDocIds = [],
  onClose,
}: {
  presetDocIds?: string[]
  onClose: () => void
}) {
  const { data } = useStore()
  const navigate = useNavigate()

  const [styles, setStyles] = useState<InterviewStyle[]>([])
  const [notes, setNotes] = useState<ResumeNote[]>([])
  const [styleId, setStyleId] = useState('')
  const [count, setCount] = useState(8)
  const [difficulty, setDifficulty] = useState('standard')
  const [docIds, setDocIds] = useState<string[]>(presetDocIds)
  const [noteIds, setNoteIds] = useState<string[]>([])
  const [manual, setManual] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [noteDraft, setNoteDraft] = useState<{ title: string; content: string } | null>(null)
  const [weakTitle, setWeakTitle] = useState('')
  const [weakOptions, setWeakOptions] = useState<string[]>([])
  const [weakItems, setWeakItems] = useState<string[]>([])

  useEffect(() => {
    void (async () => {
      try {
        const [styleRes, noteRes, sessionRes] = await Promise.all([
          api.listInterviewStyles(),
          api.listResumeNotes(),
          api.listInterviews(),
        ])
        setStyles(styleRes.styles)
        setNotes(noteRes.notes)
        const weak = sessionRes.sessions.find(
          (session) => session.status === 'finished' && ((session.report_data?.to_fix as string[]) ?? []).length > 0,
        )
        if (weak) {
          setWeakTitle(weak.title)
          const items = ((weak.report_data?.to_fix as string[]) ?? []).slice(0, 5)
          setWeakOptions(items)
          setWeakItems(items)
        }
        setStyleId((prev) => prev || styleRes.styles[0]?.id || '')
      } catch (err) {
        setError(err instanceof Error ? err.message : '加载失败')
      }
    })()
  }, [])


  const toggle = (list: string[], id: string) =>
    list.includes(id) ? list.filter((x) => x !== id) : [...list, id]

  const addNote = async () => {
    if (!noteDraft || !noteDraft.title.trim() || !noteDraft.content.trim()) return
    try {
      const res = await api.createResumeNote({ title: noteDraft.title.trim(), content: noteDraft.content.trim() })
      setNotes((prev) => [...prev, res.note])
      setNoteIds((prev) => [...prev, res.note.id])
      setNoteDraft(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存失败')
    }
  }

  const start = async () => {
    if (!styleId) return
    setBusy(true)
    setError('')
    try {
      const res = await api.createInterview({
        style_id: styleId,
        question_count: count,
        difficulty,
        doc_ids: docIds,
        resume_note_ids: noteIds,
        manual: manual.trim(),
        focus: weakItems,
      })
      navigate(`/interview/${res.session.id}`)
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : '创建失败')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-6">
      <div className="flex max-h-[86vh] w-[720px] max-w-full flex-col overflow-hidden rounded-xl border border-line/70 bg-panel/85 shadow-2xl backdrop-blur-2xl">
        <header className="flex h-11 shrink-0 items-center gap-3 border-b border-line px-4">
          <span className="text-[13px] font-medium text-fg">模拟面试</span>
          <span className="text-[10.5px] text-dim">选材料 · 选风格 · 开始</span>
          <button
            type="button"
            onClick={onClose}
            className="ml-auto inline-flex h-6 items-center rounded-md border border-line px-2 text-[11px] text-fg2 hover:border-line2 hover:text-fg"
          >
            关闭
          </button>
        </header>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
          <section>
            <div className="mb-1.5 flex items-center">
              <span className="text-[11.5px] font-medium text-fg">面试材料</span>
              <span className="ml-2 text-[10.5px] text-dim">已选 {docIds.length} 篇文档</span>
            </div>
            <div className="max-h-[260px] overflow-y-auto rounded-lg border border-line">
              {data.sections.map((section) => (
                <details key={section.id} open className="border-b border-line/60 last:border-b-0">
                  <summary className="flex cursor-pointer list-none items-center gap-1.5 bg-panel2/60 px-2.5 py-1.5 text-[11px] font-medium text-fg">
                    <Icon name="chevronDown" className="h-2.5 w-2.5 shrink-0 text-dim" />
                    {section.title}
                    <span className="ml-auto text-[9.5px] text-dim">{countDocs(section.children)}</span>
                  </summary>
                  <DocTree
                    nodes={section.children}
                    depth={1}
                    docIds={docIds}
                    onToggle={(id) => setDocIds((prev) => toggle(prev, id))}
                  />
                </details>
              ))}
            </div>
          </section>

          <section>
            <div className="mb-1.5 flex items-center">
              <span className="text-[11.5px] font-medium text-fg">简历描述</span>
              <button
                type="button"
                onClick={() => setNoteDraft({ title: '', content: '' })}
                className="ml-auto inline-flex h-6 items-center gap-1 rounded-md border border-line px-2 text-[10.5px] text-fg2 hover:border-line2 hover:text-fg"
              >
                <Icon name="plus" className="h-2.5 w-2.5" />
                新增
              </button>
            </div>
            {notes.length === 0 && !noteDraft ? (
              <p className="rounded-lg border border-dashed border-line px-2.5 py-2 text-[10.5px] text-dim">
                还没有简历条目。加一条实习/项目描述，面试官会针对它提问。
              </p>
            ) : (
              <div className="space-y-1">
                {notes.map((note) => (
                  <label key={note.id} className="flex items-center gap-2 rounded-md px-1 py-1 hover:bg-panel2">
                    <input
                      type="checkbox"
                      checked={noteIds.includes(note.id)}
                      onChange={() => setNoteIds((prev) => toggle(prev, note.id))}
                    />
                    <span className="text-[11.5px] text-fg">{note.title}</span>
                    <span className="truncate text-[10px] text-dim">{note.content.slice(0, 40)}</span>
                  </label>
                ))}
              </div>
            )}
            {noteDraft ? (
              <div className="mt-2 space-y-1.5 rounded-lg border border-line p-2">
                <input
                  value={noteDraft.title}
                  onChange={(e) => setNoteDraft({ ...noteDraft, title: e.target.value })}
                  placeholder="标题，例如：BunnyDo 实习 - 执行派发优化"
                  className="h-7 w-full rounded-md border border-line bg-bg px-2 text-[11.5px] text-fg outline-none focus:border-line2"
                />
                <textarea
                  value={noteDraft.content}
                  onChange={(e) => setNoteDraft({ ...noteDraft, content: e.target.value })}
                  placeholder="一段描述：做了什么、难点、结果"
                  className="h-16 w-full resize-none rounded-md border border-line bg-bg px-2 py-1 text-[11.5px] text-fg outline-none focus:border-line2"
                />
                <div className="flex justify-end gap-1.5">
                  <button type="button" onClick={() => setNoteDraft(null)} className="h-6 rounded-md px-2 text-[10.5px] text-dim hover:text-fg">
                    取消
                  </button>
                  <button type="button" onClick={() => void addNote()} className="h-6 rounded-md bg-accent px-2 text-[10.5px] text-white">
                    保存
                  </button>
                </div>
              </div>
            ) : null}
          </section>

          <section>
            <span className="mb-1.5 block text-[11.5px] font-medium text-fg">手动补充</span>
            <textarea
              value={manual}
              onChange={(e) => setManual(e.target.value)}
              placeholder="想被问的其他内容，例如岗位 JD、想重点练的项目"
              className="h-16 w-full resize-none rounded-lg border border-line bg-bg px-2.5 py-1.5 text-[11.5px] text-fg outline-none focus:border-line2"
            />
          </section>

          <section className="grid grid-cols-3 gap-3">
            <label className="block">
              <span className="mb-1 block text-[10.5px] text-dim">风格</span>
              <select
                value={styleId}
                onChange={(e) => setStyleId(e.target.value)}
                className="h-8 w-full rounded-md border border-line bg-bg px-2 text-[11.5px] text-fg outline-none focus:border-line2"
              >
                {styles.map((style) => (
                  <option key={style.id} value={style.id}>
                    {style.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-[10.5px] text-dim">题目数</span>
              <select
                value={count}
                onChange={(e) => setCount(Number(e.target.value))}
                className="h-8 w-full rounded-md border border-line bg-bg px-2 text-[11.5px] text-fg outline-none focus:border-line2"
              >
                {[5, 8, 12, 15].map((n) => (
                  <option key={n} value={n}>
                    {n} 题
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-[10.5px] text-dim">难度</span>
              <select
                value={difficulty}
                onChange={(e) => setDifficulty(e.target.value)}
                className="h-8 w-full rounded-md border border-line bg-bg px-2 text-[11.5px] text-fg outline-none focus:border-line2"
              >
                {DIFFICULTIES.map((d) => (
                  <option key={d.value} value={d.value}>
                    {d.label}
                  </option>
                ))}
              </select>
            </label>
          </section>

          {weakOptions.length > 0 ? (
            <section className="space-y-1.5">
              <p className="text-[11px] font-medium text-fg">带上上次的薄弱点</p>
              <p className="text-[10px] text-dim">{weakTitle} 的「该补」，勾选后会成为这次的重点</p>
              <div className="flex flex-wrap gap-1.5">
                {weakOptions.map((item) => {
                  const on = weakItems.includes(item)
                  return (
                    <button
                      key={item}
                      type="button"
                      onClick={() => setWeakItems((prev) => toggle(prev, item))}
                      className={`rounded-md border px-2 py-1 text-[10.5px] ${
                        on ? 'border-warn/50 bg-warn/10 text-warn' : 'border-line text-dim hover:border-line2'
                      }`}
                    >
                      {item}
                    </button>
                  )
                })}
              </div>
            </section>
          ) : null}

          {error ? <p className="text-[11px] text-danger">{error}</p> : null}
        </div>

        <footer className="flex shrink-0 items-center justify-end gap-2 border-t border-line px-4 py-2.5">
          <button
            type="button"
            onClick={onClose}
            className="h-8 rounded-md border border-line px-3 text-[11.5px] text-fg2 hover:border-line2 hover:text-fg"
          >
            取消
          </button>
          <button
            type="button"
            onClick={() => void start()}
            disabled={busy || !styleId}
            className="h-8 rounded-md bg-accent px-4 text-[11.5px] font-medium text-white hover:brightness-110 disabled:opacity-50"
          >
            {busy ? '创建中…' : '开始面试'}
          </button>
        </footer>
      </div>
    </div>
  )
}
