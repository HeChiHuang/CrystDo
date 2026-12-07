import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Editor, EDITOR_EVENT, LOG_LEVEL } from 'sketching-core'
import { DeltaSet, Op, OP_TYPE } from 'sketching-delta'
import { Image, Rect, Text } from 'sketching-plugin'
import { Icon } from './ui'
import { FONT_OPTIONS, dataFromText, firstConfig, patchData, readText } from '../lib/resumeEdit'
import raw from '../spike/resume.json?raw'

DeltaSet.register(Rect)
DeltaSet.register(Text)
DeltaSet.register(Image)

const data = JSON.parse(raw) as {
  x: number
  y: number
  width: number
  height: number
  deltaSetLike: Record<string, unknown>
}

const STAGE_WIDTH = data.x + data.width + 40
const STAGE_HEIGHT = data.y + data.height + 60

function mountBackground(container: HTMLDivElement) {
  const canvas = document.createElement('canvas')
  canvas.style.position = 'absolute'
  canvas.style.left = '0'
  canvas.style.top = '0'
  canvas.style.zIndex = '0'
  const ctx = canvas.getContext('2d')
  if (!ctx) return () => undefined

  const draw = () => {
    const ratio = window.devicePixelRatio || 1
    const width = container.clientWidth
    const height = container.clientHeight
    canvas.width = Math.floor(width * ratio)
    canvas.height = Math.floor(height * ratio)
    canvas.style.width = `${width}px`
    canvas.style.height = `${height}px`
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    ctx.clearRect(0, 0, width, height)
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(data.x, data.y, data.width, data.height)
  }

  draw()
  container.insertBefore(canvas, container.firstChild)
  window.addEventListener('resize', draw)
  return () => {
    window.removeEventListener('resize', draw)
    canvas.remove()
  }
}

type Tool = 'select' | 'text' | 'rect' | 'image'

const TOOLS: { key: Tool; label: string; icon: 'check' | 'file' | 'plus' | 'upload' }[] = [
  { key: 'select', label: '选择', icon: 'check' },
  { key: 'text', label: '文本', icon: 'file' },
  { key: 'rect', label: '矩形', icon: 'plus' },
  { key: 'image', label: '图片', icon: 'upload' },
]

const COLOR_PRESETS = ['#1F2329', '#4E5969', '#86909C', '#F53F3F', '#FF7D00', '#00B42A', '#165DFF', '#722ED1']

export default function ResumeSpike() {
  const navigate = useNavigate()
  const holder = useRef<HTMLDivElement>(null)
  const editorRef = useRef<Editor | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const [tool, setTool] = useState<Tool>('select')
  const [status, setStatus] = useState('初始化中…')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [, setVersion] = useState(0)
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null)

  useEffect(() => {
    const el = holder.current
    if (!el) return
    const editor = new Editor({
      deltaSet: new DeltaSet(data.deltaSetLike),
      logLevel: LOG_LEVEL.ERROR,
    })
    editorRef.current = editor
    ;(window as any).__resumeEditor = editor
    editor.onMount(el)
    const unmountBackground = mountBackground(el)

    const syncSelection = () => {
      const ids = Array.from(editor.selection.getActiveDeltaIds()) as string[]
      setSelectedId(ids[0] ?? null)
    }
    const onInsertState = () => setTool('select')
    const onChange = () => {
      setVersion((v) => v + 1)
      setStatus(`${Object.keys(editor.deltaSet.getDeltas()).length} 个元素`)
    }
    editor.event.on(EDITOR_EVENT.SELECTION_CHANGE, syncSelection)
    editor.event.on(EDITOR_EVENT.INSERT_STATE, onInsertState)
    editor.event.on(EDITOR_EVENT.CONTENT_CHANGE, onChange)
    setStatus(`${Object.keys(editor.deltaSet.getDeltas()).length} 个元素`)

    return () => {
      editor.event.off(EDITOR_EVENT.SELECTION_CHANGE, syncSelection)
      editor.event.off(EDITOR_EVENT.INSERT_STATE, onInsertState)
      editor.event.off(EDITOR_EVENT.CONTENT_CHANGE, onChange)
      unmountBackground()
      editor.destroy()
      editorRef.current = null
    }
  }, [])

  // 在 window 捕获阶段接管简历区域的滚轮：canvas 和页面都拿不到，且按内容夹紧
  useEffect(() => {
    const onWheel = (event: WheelEvent) => {
      const el = scroller.current
      if (!el) return
      const rect = el.getBoundingClientRect()
      if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) {
        return
      }
      event.preventDefault()
      event.stopPropagation()
      const max = el.scrollHeight - el.clientHeight
      if (max <= 0) return
      el.scrollTop = Math.max(0, Math.min(max, el.scrollTop + event.deltaY))
    }
    window.addEventListener('wheel', onWheel, { passive: false, capture: true })
    return () => window.removeEventListener('wheel', onWheel, { capture: true } as EventListenerOptions)
  }, [])

  const selected = selectedId && editorRef.current ? (editorRef.current.deltaSet.get(selectedId) as any) : null

  const revise = (id: string, attrs: Record<string, string>, z?: number) => {
    const editor = editorRef.current
    if (!editor) return
    editor.state.apply(Op.from(OP_TYPE.REVISE, z === undefined ? { id, attrs } : { id, attrs, z }))
    setVersion((v) => v + 1)
  }

  const applyText = (patch: Record<string, string>) => {
    if (!selected || selected.key !== 'text') return
    revise(selected.id, { DATA: patchData(selected, patch) })
  }

  const applyRect = (key: string, value: string) => {
    if (!selected) return
    revise(selected.id, { [key]: value })
  }

  const removeSelected = () => {
    const editor = editorRef.current
    if (!editor || !selectedId) return
    editor.state.apply(Op.from(OP_TYPE.DELETE, { id: selectedId, parentId: 'ROOT' }))
    setSelectedId(null)
  }

  const duplicateSelected = () => {
    const editor = editorRef.current
    if (!editor || !selected) return
    const json = selected.toJSON()
    const copy = DeltaSet.create({
      ...json,
      id: `cp${Date.now().toString(36)}`,
      x: json.x + 16,
      y: json.y + 16,
    })
    editor.state.apply(Op.from(OP_TYPE.INSERT, { delta: copy, parentId: 'ROOT' }))
  }

  const moveZ = (delta: number) => {
    if (!selected) return
    revise(selected.id, {}, (selected.getZ() ?? 0) + delta)
  }

  const startInsert = (kind: 'text' | 'rect') => {
    const editor = editorRef.current
    if (!editor) return
    editor.canvas.grab.close()
    editor.canvas.insert.close()
    if (kind === 'text') {
      editor.canvas.insert.start({ key: 'text', x: 0, y: 0, width: 0, height: 0 })
    } else {
      editor.canvas.insert.start({
        key: 'rect',
        x: 0,
        y: 0,
        width: 0,
        height: 0,
        attrs: { 'border-color': '#C9CDD4', 'border-width': '2', 'fill-color': 'transparent' },
      })
    }
    setTool(kind)
  }

  const onImagePicked = async (file: File) => {
    const editor = editorRef.current
    if (!editor) return
    const src = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result))
      reader.onerror = () => reject(new Error('读取图片失败'))
      reader.readAsDataURL(file)
    })
    editor.canvas.grab.close()
    editor.canvas.insert.close()
    editor.canvas.insert.start({
      key: 'image',
      x: 0,
      y: 0,
      width: 0,
      height: 0,
      attrs: { src, mode: 'cover', 'border-width': '0', 'border-color': '#DADADA' },
    })
    setTool('image')
  }

  const textConfig = selected?.key === 'text' ? firstConfig(selected) : null

  return (
    <div className="flex h-full flex-col bg-bg">
      <header className="flex h-10 shrink-0 items-center gap-2 border-b border-line bg-panel px-3">
        <button
          type="button"
          onClick={() => navigate('/')}
          aria-label="返回工作台"
          title="返回工作台"
          className="flex h-6 w-6 items-center justify-center rounded-md text-dim hover:bg-panel2 hover:text-fg"
        >
          <Icon name="arrowLeft" className="h-4 w-4" />
        </button>
        <span className="text-[12px] font-medium text-fg">简历</span>
        <span className="text-[10.5px] text-dim">{status}</span>
        <div className="ml-auto flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => editorRef.current?.history.undo()}
            className="h-6 rounded border border-line px-2 text-[11px] text-fg2 hover:border-line2 hover:text-fg"
          >
            撤销
          </button>
          <button
            type="button"
            onClick={() => editorRef.current?.history.redo()}
            className="h-6 rounded border border-line px-2 text-[11px] text-fg2 hover:border-line2 hover:text-fg"
          >
            重做
          </button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        <aside className="flex w-[64px] shrink-0 flex-col items-center gap-1 border-r border-line bg-panel py-2">
          {TOOLS.map((item) => {
            const active = tool === item.key
            return (
              <button
                key={item.key}
                type="button"
                title={item.label}
                aria-label={item.label}
                onClick={() => {
                  if (item.key === 'select') {
                    editorRef.current?.canvas.insert.close()
                    editorRef.current?.canvas.grab.close()
                    setTool('select')
                    return
                  }
                  if (item.key === 'image') {
                    fileRef.current?.click()
                    return
                  }
                  startInsert(item.key)
                }}
                className={`flex h-[44px] w-[52px] flex-col items-center justify-center gap-0.5 rounded-md text-[10px] transition-colors ${
                  active ? 'bg-accent-soft text-accent-text' : 'text-dim hover:bg-panel2 hover:text-fg2'
                }`}
              >
                <Icon name={item.icon} className="h-4 w-4" />
                {item.label}
              </button>
            )
          })}
        </aside>

        <div ref={scroller} className="min-h-0 flex-1 overflow-auto overscroll-contain">
          <div
            ref={holder}
            className="relative mx-auto"
            style={{ width: STAGE_WIDTH, height: STAGE_HEIGHT }}
            onDoubleClick={() => {
              if (!selected || selected.key !== 'text') return
              setEditing({ id: selected.id, text: readText(selected) })
            }}
          />
        </div>

        <aside className="w-[232px] shrink-0 overflow-y-auto border-l border-line bg-panel p-3">
          {!selected ? (
            <p className="text-[10.5px] leading-relaxed text-dim">点击画布里的元素选中，右侧会出现它的属性。</p>
          ) : (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-fg">
                  {selected.key === 'text' ? '文本' : selected.key === 'rect' ? '矩形 / 分割线' : '图片'}
                </span>
                <span className="text-[9.5px] text-dim">{selected.id}</span>
              </div>

              {textConfig ? (
                <>
                  <label className="block text-[10px] text-dim">
                    字体
                    <select
                      value={textConfig.FAMILY}
                      onChange={(e) => applyText({ FAMILY: e.target.value })}
                      className="mt-1 h-7 w-full rounded border border-line bg-bg px-1.5 text-[11px] text-fg"
                    >
                      {FONT_OPTIONS.map((font) => (
                        <option key={font.value} value={font.value}>
                          {font.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  <div className="flex items-center gap-2">
                    <label className="flex-1 text-[10px] text-dim">
                      字号
                      <input
                        type="number"
                        min={8}
                        max={96}
                        value={Number(textConfig.SIZE)}
                        onChange={(e) => applyText({ SIZE: e.target.value })}
                        className="mt-1 h-7 w-full rounded border border-line bg-bg px-1.5 text-[11px] text-fg"
                      />
                    </label>
                    <label className="flex-1 text-[10px] text-dim">
                      行高
                      <input
                        type="number"
                        min={0.8}
                        max={3}
                        step={0.1}
                        value={Number(textConfig.LINE_HEIGHT)}
                        onChange={(e) => applyText({ LINE_HEIGHT: e.target.value })}
                        className="mt-1 h-7 w-full rounded border border-line bg-bg px-1.5 text-[11px] text-fg"
                      />
                    </label>
                  </div>

                  <div className="flex items-center gap-1">
                    {([
                      { label: 'B', patch: { WEIGHT: textConfig.WEIGHT === 'bold' ? 'normal' : 'bold' }, on: textConfig.WEIGHT === 'bold' },
                      { label: 'I', patch: { STYLE: textConfig.STYLE === 'italic' ? 'normal' : 'italic' }, on: textConfig.STYLE === 'italic' },
                      { label: 'U', patch: { UNDERLINE: textConfig.UNDERLINE === 'true' ? 'false' : 'true' }, on: textConfig.UNDERLINE === 'true' },
                    ] as { label: string; patch: Record<string, string>; on: boolean }[]).map((btn) => (
                      <button
                        key={btn.label}
                        type="button"
                        onClick={() => applyText(btn.patch)}
                        className={`h-7 w-8 rounded border text-[11px] ${
                          btn.on ? 'border-accent/60 bg-accent-soft text-accent-text' : 'border-line text-fg2 hover:border-line2'
                        }`}
                      >
                        {btn.label}
                      </button>
                    ))}
                  </div>

                  <label className="block text-[10px] text-dim">
                    文字颜色
                    <input
                      type="color"
                      value={textConfig.COLOR.slice(0, 7)}
                      onChange={(e) => applyText({ COLOR: e.target.value })}
                      className="mt-1 h-7 w-full rounded border border-line bg-transparent"
                    />
                  </label>
                </>
              ) : null}

              {selected.key === 'rect' ? (
                <>
                  <label className="block text-[10px] text-dim">
                    线的颜色
                    <input
                      type="color"
                      value={(selected.attrs['border-color'] ?? '#C9CDD4').slice(0, 7)}
                      onChange={(e) => applyRect('border-color', e.target.value)}
                      className="mt-1 h-7 w-full rounded border border-line bg-transparent"
                    />
                  </label>
                  <label className="block text-[10px] text-dim">
                    线宽
                    <input
                      type="number"
                      min={0}
                      max={20}
                      value={Number(selected.attrs['border-width'] ?? 2)}
                      onChange={(e) => applyRect('border-width', e.target.value)}
                      className="mt-1 h-7 w-full rounded border border-line bg-bg px-1.5 text-[11px] text-fg"
                    />
                  </label>
                  <div className="flex items-center gap-1">
                    {COLOR_PRESETS.map((color) => (
                      <button
                        key={color}
                        type="button"
                        aria-label={color}
                        onClick={() => applyRect('border-color', color)}
                        className="h-4 w-4 rounded-sm border border-white/20"
                        style={{ background: color }}
                      />
                    ))}
                  </div>
                </>
              ) : null}

              <div className="grid grid-cols-2 gap-1.5 pt-1">
                <button type="button" onClick={() => moveZ(1)} className="h-7 rounded border border-line text-[10.5px] text-fg2 hover:border-line2">
                  上移
                </button>
                <button type="button" onClick={() => moveZ(-1)} className="h-7 rounded border border-line text-[10.5px] text-fg2 hover:border-line2">
                  下移
                </button>
                <button type="button" onClick={duplicateSelected} className="h-7 rounded border border-line text-[10.5px] text-fg2 hover:border-line2">
                  复制
                </button>
                <button type="button" onClick={removeSelected} className="h-7 rounded border border-danger/40 text-[10.5px] text-danger hover:bg-danger/10">
                  删除
                </button>
              </div>

              {selected.key === 'text' ? (
                <button
                  type="button"
                  onClick={() => setEditing({ id: selected.id, text: readText(selected) })}
                  className="h-7 w-full rounded bg-accent text-[10.5px] text-white hover:brightness-110"
                >
                  编辑文字
                </button>
              ) : null}
            </div>
          )}
        </aside>
      </div>

      <input
        ref={fileRef}
        type="file"
        accept="image/*,.svg"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file) void onImagePicked(file)
          e.target.value = ''
        }}
      />

      {editing ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-6">
          <div className="w-full max-w-[520px] rounded-xl border border-line bg-panel p-3 shadow-2xl">
            <p className="mb-2 text-[11px] font-semibold text-fg">编辑文字</p>
            <textarea
              autoFocus
              value={editing.text}
              onChange={(e) => setEditing({ ...editing, text: e.target.value })}
              className="h-[220px] w-full resize-none rounded-md border border-line bg-bg p-2 text-[12px] text-fg outline-none"
            />
            <div className="mt-2 flex justify-end gap-1.5">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="h-7 rounded border border-line px-3 text-[11px] text-fg2 hover:border-line2"
              >
                取消
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!editorRef.current) return
                  const el = editorRef.current.deltaSet.get(editing.id) as any
                  if (!el) return
                  const base = firstConfig(el)
                  revise(editing.id, { DATA: dataFromText(editing.text, base) })
                  setEditing(null)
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
