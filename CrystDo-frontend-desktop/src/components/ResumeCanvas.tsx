import { useEffect, useRef, useState } from 'react'
import type { ResumeDoc, ResumeElement } from '../lib/resume'
import { elements, textOf, textStyle } from '../lib/resume'

interface Props {
  doc: ResumeDoc
  scale: number
  editable?: boolean
  selectedId?: string | null
  onSelect?: (id: string | null) => void
  onPatch?: (id: string, patch: Partial<Pick<ResumeElement, 'x' | 'y' | 'width' | 'height'>>) => void
  onTextCommit?: (id: string, text: string) => void
}

interface DragState {
  id: string
  mode: 'move' | 'resize'
  startX: number
  startY: number
  orig: { x: number; y: number; width: number; height: number }
  dx: number
  dy: number
}

export function ResumeCanvas({
  doc,
  scale,
  editable = false,
  selectedId = null,
  onSelect,
  onPatch,
  onTextCommit,
}: Props) {
  const [editingId, setEditingId] = useState<string | null>(null)
  const [drag, setDrag] = useState<DragState | null>(null)
  const dragRef = useRef<DragState | null>(null)
  dragRef.current = drag

  useEffect(() => {
    if (!drag) return
    const onMove = (event: PointerEvent) => {
      const current = dragRef.current
      if (!current) return
      setDrag({
        ...current,
        dx: (event.clientX - current.startX) / scale,
        dy: (event.clientY - current.startY) / scale,
      })
    }
    const onUp = () => {
      const current = dragRef.current
      if (current && onPatch) {
        const { orig, dx, dy, mode, id } = current
        if (mode === 'move') {
          onPatch(id, { x: Math.round(orig.x + dx), y: Math.round(orig.y + dy) })
        } else {
          onPatch(id, {
            width: Math.max(20, Math.round(orig.width + dx)),
            height: Math.max(12, Math.round(orig.height + dy)),
          })
        }
      }
      setDrag(null)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
  }, [drag, scale, onPatch])

  const beginDrag = (event: React.PointerEvent, el: ResumeElement, mode: 'move' | 'resize') => {
    if (!editable || editingId === el.id) return
    event.stopPropagation()
    event.preventDefault()
    onSelect?.(el.id)
    setDrag({
      id: el.id,
      mode,
      startX: event.clientX,
      startY: event.clientY,
      orig: { x: el.x, y: el.y, width: el.width, height: el.height },
      dx: 0,
      dy: 0,
    })
  }

  const list = elements(doc).slice().sort((a, b) => (a.z ?? 0) - (b.z ?? 0))

  return (
    <div
      className="relative overflow-hidden bg-white text-black shadow-[0_10px_40px_rgba(0,0,0,0.35)]"
      style={{ width: doc.width * scale, height: doc.height * scale }}
      onPointerDown={() => {
        if (editable) {
          setEditingId(null)
          onSelect?.(null)
        }
      }}
    >
      <div
        className="absolute top-0 left-0 origin-top-left"
        style={{ width: doc.width, height: doc.height, transform: `scale(${scale})` }}
      >
        {list.map((el) => {
          const active = editingId === el.id
          const selected = selectedId === el.id
          const dragging = drag?.id === el.id ? drag : null
          const x = (dragging && dragging.mode === 'move' ? dragging.orig.x + dragging.dx : el.x)
          const y = (dragging && dragging.mode === 'move' ? dragging.orig.y + dragging.dy : el.y)
          const width = dragging && dragging.mode === 'resize' ? Math.max(20, dragging.orig.width + dragging.dx) : el.width
          const height =
            dragging && dragging.mode === 'resize' ? Math.max(12, dragging.orig.height + dragging.dy) : el.height

          if (el.key === 'rect') {
            const attrs = el.attrs ?? {}
            const bw = Number(attrs['border-width'] ?? 0)
            return (
              <div
                key={el.id}
                onPointerDown={(e) => beginDrag(e, el, 'move')}
                className={editable ? 'absolute cursor-move' : 'absolute'}
                style={{
                  left: x,
                  top: y,
                  width,
                  height,
                  zIndex: el.z ?? 0,
                  background: attrs['fill-color'] ?? 'transparent',
                  borderLeft: attrs.L === 'true' ? `${bw}px solid ${attrs['border-color']}` : undefined,
                  borderRight: attrs.R === 'true' ? `${bw}px solid ${attrs['border-color']}` : undefined,
                  borderTop: attrs.T === 'true' ? `${bw}px solid ${attrs['border-color']}` : undefined,
                  borderBottom: attrs.B === 'true' ? `${bw}px solid ${attrs['border-color']}` : undefined,
                  outline: selected ? '1px dashed rgba(77,107,254,0.9)' : undefined,
                }}
              >
                {selected && editable ? (
                  <span
                    onPointerDown={(e) => beginDrag(e, el, 'resize')}
                    className="absolute right-0 bottom-0 h-2.5 w-2.5 translate-x-1/2 translate-y-1/2 cursor-nwse-resize rounded-sm border border-white bg-accent"
                  />
                ) : null}
              </div>
            )
          }

          const style = textStyle(el)
          const text = textOf(el)
          return (
            <div
              key={el.id}
              onPointerDown={(e) => beginDrag(e, el, 'move')}
              onDoubleClick={() => {
                if (!editable) return
                setEditingId(el.id)
                onSelect?.(el.id)
              }}
              className={editable && !active ? 'absolute cursor-move' : 'absolute'}
              style={{
                left: x,
                top: y,
                width,
                height,
                zIndex: el.z ?? 0,
                outline: selected ? '1px dashed rgba(77,107,254,0.9)' : undefined,
              }}
            >
              {active ? (
                <div
                  contentEditable
                  suppressContentEditableWarning
                  autoFocus
                  onPointerDown={(e) => e.stopPropagation()}
                  onBlur={(e) => {
                    onTextCommit?.(el.id, e.currentTarget.innerText)
                    setEditingId(null)
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      e.currentTarget.blur()
                    }
                  }}
                  className="h-full w-full outline-none"
                  style={{
                    fontSize: style.size,
                    color: style.color,
                    fontWeight: style.weight,
                    lineHeight: style.lineHeight,
                    whiteSpace: 'pre-wrap',
                    wordBreak: 'break-word',
                  }}
                >
                  {text}
                </div>
              ) : (
                <div
                  style={{
                    fontSize: style.size,
                    color: style.color,
                    fontWeight: style.weight,
                    lineHeight: style.lineHeight,
                    whiteSpace: 'pre-wrap',
                    wordBreak: 'break-word',
                  }}
                >
                  {text}
                </div>
              )}
              {selected && editable ? (
                <span
                  onPointerDown={(e) => beginDrag(e, el, 'resize')}
                  className="absolute right-0 bottom-0 h-2.5 w-2.5 translate-x-1/2 translate-y-1/2 cursor-nwse-resize rounded-sm border border-white bg-accent"
                />
              ) : null}
            </div>
          )
        })}
      </div>
    </div>
  )
}
