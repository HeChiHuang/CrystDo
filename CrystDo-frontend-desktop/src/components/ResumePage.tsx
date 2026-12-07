import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { api } from '../api/client'
import type { ResumeSummary } from '../api/client'
import { ResumeCanvas } from './ResumeCanvas'
import { Icon } from './ui'
import { addLine, addText, blankResume, getElement, parseResume, removeElement, setText } from '../lib/resume'
import type { ResumeDoc } from '../lib/resume'

export default function ResumePage() {
  const { id } = useParams<{ id: string }>()
  return id ? <ResumeEditor id={id} /> : <ResumeList />
}

/* ---------------- 列表 ---------------- */

function ResumeList() {
  const navigate = useNavigate()
  const [items, setItems] = useState<ResumeSummary[]>([])
  const [error, setError] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  const load = useCallback(async () => {
    try {
      const res = await api.listResumes()
      setItems(res.resumes)
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载失败')
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const upload = async (file: File) => {
    try {
      const text = await file.text()
      if (!parseResume(text)) {
        setError('这个 JSON 不是 CanvasEditor 的简历格式')
        return
      }
      const res = await api.createResume({ title: file.name.replace(/\.json$/i, ''), data: text })
      navigate(`/resume/${res.resume.id}`)
    } catch (err) {
      setError(err instanceof Error ? err.message : '上传失败')
    }
  }

  const createBlank = async () => {
    const doc = blankResume('我的简历')
    const res = await api.createResume({ title: '未命名简历', data: JSON.stringify(doc) })
    navigate(`/resume/${res.resume.id}`)
  }

  const remove = async (item: ResumeSummary) => {
    if (!window.confirm(`删除「${item.title}」？`)) return
    await api.deleteResume(item.id)
    await load()
  }

  return (
    <div className="h-full overflow-y-auto px-7 py-6">
      <div className="mx-auto max-w-[900px]">
        <div className="flex items-center gap-2">
          <h1 className="text-[17px] font-semibold text-fg">简历</h1>
          <span className="text-[11px] text-dim">CanvasEditor 格式，可自由拖动排版</span>
          <div className="ml-auto flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="inline-flex h-7 items-center gap-1 rounded-md border border-line px-2.5 text-[11.5px] text-fg2 hover:border-line2 hover:text-fg"
            >
              <Icon name="upload" className="h-3 w-3" />
              上传 JSON
            </button>
            <button
              type="button"
              onClick={() => void createBlank()}
              className="inline-flex h-7 items-center gap-1 rounded-md bg-accent px-2.5 text-[11.5px] font-medium text-white hover:brightness-110"
            >
              <Icon name="plus" className="h-3 w-3" />
              新建空白
            </button>
          </div>
        </div>

        {error ? <p className="mt-2 text-[11px] text-danger">{error}</p> : null}

        <div className="mt-4 grid grid-cols-2 gap-3">
          {items.map((item) => (
            <div key={item.id} className="group rounded-xl border border-line bg-panel p-3">
              <div className="flex items-center gap-2">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-warn/15 text-warn">
                  <Icon name="file" className="h-4 w-4" />
                </span>
                <span className="min-w-0 flex-1 truncate text-[12.5px] font-medium text-fg">{item.title}</span>
              </div>
              <p className="mt-2 text-[10.5px] text-dim">更新于 {new Date(item.updated_at).toLocaleString('zh-CN')}</p>
              <div className="mt-2 flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => navigate(`/resume/${item.id}`)}
                  className="h-6 rounded-md bg-accent px-2.5 text-[10.5px] text-white hover:brightness-110"
                >
                  打开
                </button>
                <button
                  type="button"
                  onClick={() => void remove(item)}
                  className="h-6 rounded-md px-2 text-[10.5px] text-dim opacity-0 transition-opacity group-hover:opacity-100 hover:text-danger"
                >
                  删除
                </button>
              </div>
            </div>
          ))}
        </div>

        {items.length === 0 ? (
          <div className="mt-6 rounded-xl border border-dashed border-line px-4 py-12 text-center">
            <p className="text-[12px] text-fg">还没有简历</p>
            <p className="mt-1 text-[10.5px] text-dim">上传 CanvasEditor 导出的 JSON，或者从空白开始</p>
          </div>
        ) : null}

        <input
          ref={fileRef}
          type="file"
          accept=".json,application/json"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0]
            if (file) void upload(file)
            e.target.value = ''
          }}
        />
      </div>
    </div>
  )
}

/* ---------------- 编辑器 ---------------- */

function ResumeEditor({ id }: { id: string }) {
  const navigate = useNavigate()
  const [doc, setDoc] = useState<ResumeDoc | null>(null)
  const [title, setTitle] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [scale, setScale] = useState(0.8)
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const stageRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    void (async () => {
      try {
        const record = await api.getResume(id)
        setTitle(record.title)
        const parsed = parseResume(record.data)
        if (!parsed) throw new Error('简历数据无法解析')
        setDoc(parsed)
      } catch (err) {
        setError(err instanceof Error ? err.message : '加载失败')
      }
    })()
  }, [id])

  useEffect(() => {
    const measure = () => {
      const width = stageRef.current?.clientWidth ?? 900
      const next = Math.min(1, (width - 80) / 794)
      setScale(Math.max(0.3, next))
    }
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [doc])

  const patch = (elementId: string, next: Partial<{ x: number; y: number; width: number; height: number }>) => {
    setDoc((prev) => {
      if (!prev) return prev
      const copy = structuredClone(prev)
      const el = getElement(copy, elementId)
      if (el) Object.assign(el, next)
      return copy
    })
    setDirty(true)
  }

  const commitText = (elementId: string, text: string) => {
    setDoc((prev) => {
      if (!prev) return prev
      const copy = structuredClone(prev)
      const el = getElement(copy, elementId)
      if (el) setText(el, text)
      return copy
    })
    setDirty(true)
  }

  const styleText = (patchStyle: { size?: number; color?: string; bold?: boolean }) => {
    if (!doc || !selectedId) return
    const el = getElement(doc, selectedId)
    if (!el || el.key !== 'text') return
    setDoc((prev) => {
      if (!prev) return prev
      const copy = structuredClone(prev)
      const target = getElement(copy, selectedId)
      if (!target?.attrs.DATA) return prev
      try {
        const paragraphs = JSON.parse(target.attrs.DATA) as { chars?: { char: string; config: Record<string, string> }[]; config?: Record<string, string> }[]
        for (const p of paragraphs) {
          for (const run of p.chars ?? []) {
            run.config = { ...run.config }
            if (patchStyle.size) run.config.SIZE = String(patchStyle.size)
            if (patchStyle.color) run.config.COLOR = patchStyle.color
            if (patchStyle.bold !== undefined) run.config.WEIGHT = patchStyle.bold ? 'bold' : 'normal'
          }
        }
        target.attrs = { ...target.attrs, DATA: JSON.stringify(paragraphs) }
      } catch {
        return prev
      }
      return copy
    })
    setDirty(true)
  }

  const styleRect = (field: 'fill-color' | 'border-color', value: string) => {
    if (!doc || !selectedId) return
    setDoc((prev) => {
      if (!prev) return prev
      const copy = structuredClone(prev)
      const el = getElement(copy, selectedId)
      if (el) el.attrs = { ...el.attrs, [field]: value }
      return copy
    })
    setDirty(true)
  }

  const save = async () => {
    if (!doc || saving) return
    setSaving(true)
    try {
      await api.updateResume(id, { title: title || '未命名简历', data: JSON.stringify(doc) })
      setDirty(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存失败')
    } finally {
      setSaving(false)
    }
  }

  if (error) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2">
        <p className="text-[12px] text-danger">{error}</p>
        <button type="button" onClick={() => navigate('/resume')} className="text-[11px] text-fg2 underline">
          返回列表
        </button>
      </div>
    )
  }

  if (!doc) {
    return <div className="flex h-full items-center justify-center text-[12px] text-dim">正在打开简历…</div>
  }

  const selected = selectedId ? getElement(doc, selectedId) : undefined

  return (
    <div className="flex h-full min-h-0 flex-col bg-bg">
      <header className="flex h-11 shrink-0 items-center gap-2 border-b border-line px-3">
        <button
          type="button"
          onClick={() => navigate('/resume')}
          className="flex h-7 w-7 items-center justify-center rounded-md text-dim hover:bg-panel2 hover:text-fg"
          aria-label="返回"
        >
          <Icon name="arrowLeft" className="h-4 w-4" />
        </button>
        <input
          value={title}
          onChange={(e) => {
            setTitle(e.target.value)
            setDirty(true)
          }}
          className="h-7 w-[220px] rounded-md border border-line bg-bg px-2 text-[12px] text-fg outline-none focus:border-line2"
        />
        <button
          type="button"
          onClick={() => void save()}
          disabled={!dirty || saving}
          className="h-7 rounded-md bg-accent px-3 text-[11.5px] font-medium text-white disabled:opacity-40"
        >
          {saving ? '保存中…' : dirty ? '保存' : '已保存'}
        </button>

        <div className="mx-2 h-5 w-px bg-line" />

        <button
          type="button"
          onClick={() => {
            const el = addText(doc, '新文本', 120, Math.max(60, doc.height / 2))
            setDirty(true)
            setSelectedId(el.id)
          }}
          className="h-7 rounded-md border border-line px-2 text-[11px] text-fg2 hover:border-line2 hover:text-fg"
        >
          + 文本
        </button>
        <button
          type="button"
          onClick={() => {
            const el = addLine(doc)
            setDirty(true)
            setSelectedId(el.id)
          }}
          className="h-7 rounded-md border border-line px-2 text-[11px] text-fg2 hover:border-line2 hover:text-fg"
        >
          + 横线
        </button>
        <button
          type="button"
          disabled={!selectedId}
          onClick={() => {
            if (!selectedId) return
            removeElement(doc, selectedId)
            setDoc({ ...doc })
            setSelectedId(null)
            setDirty(true)
          }}
          className="h-7 rounded-md border border-line px-2 text-[11px] text-fg2 hover:border-danger/60 hover:text-danger disabled:opacity-40"
        >
          删除
        </button>

        {selected?.key === 'text' ? (
          <div className="ml-auto flex items-center gap-1.5 text-[11px] text-dim">
            <span>字号</span>
            <input
              type="number"
              min={8}
              max={72}
              defaultValue={Number(JSON.parse(selected.attrs.DATA || '[]')[0]?.chars?.[0]?.config?.SIZE || 13)}
              key={selected.id}
              onChange={(e) => styleText({ size: Number(e.target.value) })}
              className="h-6 w-12 rounded border border-line bg-bg px-1 text-[11px] text-fg outline-none"
            />
            <input
              type="color"
              defaultValue={JSON.parse(selected.attrs.DATA || '[]')[0]?.chars?.[0]?.config?.COLOR || '#1F2329'}
              onChange={(e) => styleText({ color: e.target.value })}
              className="h-6 w-6 rounded border border-line bg-transparent"
              aria-label="文字颜色"
            />
            <button
              type="button"
              onClick={() => styleText({ bold: true })}
              className="h-6 w-6 rounded border border-line font-bold text-fg2 hover:border-line2"
            >
              B
            </button>
          </div>
        ) : null}

        {selected?.key === 'rect' ? (
          <div className="ml-auto flex items-center gap-1.5 text-[11px] text-dim">
            <span>颜色</span>
            <input
              type="color"
              defaultValue={(selected.attrs['border-color'] ?? '#FF0000').slice(0, 7)}
              onChange={(e) => styleRect('border-color', e.target.value)}
              className="h-6 w-6 rounded border border-line bg-transparent"
              aria-label="线条颜色"
            />
          </div>
        ) : null}
      </header>

      <div ref={stageRef} className="min-h-0 flex-1 overflow-auto bg-[#dfe1e6] p-6">
        <div className="mx-auto" style={{ width: doc.width * scale }}>
          <ResumeCanvas
            doc={doc}
            scale={scale}
            editable
            selectedId={selectedId}
            onSelect={setSelectedId}
            onPatch={patch}
            onTextCommit={commitText}
          />
        </div>
      </div>
    </div>
  )
}
