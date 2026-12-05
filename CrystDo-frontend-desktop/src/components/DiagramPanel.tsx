import { useEffect, useRef, useState } from 'react'
import { ApiError, api } from '../api/client'
import { sanitizeCandidate } from '../lib/candidate'
import { Icon } from './ui'

type Phase = 'loading' | 'empty' | 'generating' | 'preview' | 'viewer' | 'error'

function errorText(err: unknown): string {
  if (err instanceof ApiError) return `${err.code}：${err.message}`
  return err instanceof Error ? err.message : String(err)
}

/**
 * 架构图面板：
 * - 左上角「返回文档」，整屏看图
 * - 底部悬浮输入框（像 DeepSeek 那样），不满意直接说，回车重新生成
 * - 生成后先预览，满意再保存
 */
export default function DiagramPanel({
  docId,
  docTitle,
  docContent,
  onClose,
}: {
  docId: string
  docTitle: string
  docContent: string
  onClose: () => void
}) {
  const [phase, setPhase] = useState<Phase>('loading')
  const [current, setCurrent] = useState<DiagramMeta | null>(null)
  const [spec, setSpec] = useState<unknown>(null)
  const [feedback, setFeedback] = useState('')
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [composerOpen, setComposerOpen] = useState(true)
  const busy = useRef(false)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  const refresh = async () => {
    const list = (await window.hl?.diagramList(docId)) ?? []
    if (list.length > 0) {
      setCurrent(list[0])
      setPhase('viewer')
    } else {
      setCurrent(null)
      setPhase('empty')
    }
    return list
  }

  useEffect(() => {
    void refresh().catch(() => setPhase('empty'))
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // 输入框随内容长高（最多 5 行）
  useEffect(() => {
    const el = textareaRef.current
    if (!el) return
    el.style.height = '0px'
    el.style.height = `${Math.min(132, Math.max(24, el.scrollHeight))}px`
  }, [feedback, composerOpen])

  const generate = async (previous?: unknown) => {
    if (busy.current) return
    busy.current = true
    setPhase(current ? 'viewer' : 'generating')
    setError('')
    setAttempt(1)

    let lastError = ''
    let previousSpec = previous

    try {
      for (let attempt = 0; attempt < 3; attempt++) {
        setAttempt(attempt + 1)
        const feedbackText = [feedback.trim(), lastError ? `上一次渲染失败：${lastError}` : '']
          .filter(Boolean)
          .join('\n')

        const result = await api.generateDiagram({
          title: docTitle,
          content: docContent.slice(0, 12000),
          feedback: feedbackText || undefined,
          previous_spec: previousSpec,
        })
        previousSpec = result.spec

        try {
          const cleaned = sanitizeCandidate(result.spec)
          const meta = await window.hl!.diagramRender({ docId, title: docTitle, spec: cleaned })
          setSpec(cleaned)
          setCurrent(meta)
          setFeedback('')
          setPhase('preview')
          return
        } catch (renderErr) {
          lastError = errorText(renderErr)
        }
      }

      setError(lastError || '生成失败')
      setPhase('error')
    } catch (err) {
      setError(errorText(err))
      setPhase('error')
    } finally {
      busy.current = false
      setAttempt(0)
    }
  }

  const save = async () => {
    if (!current) return
    await window.hl?.diagramSave(current.id)
    await refresh()
  }

  const discard = async () => {
    if (!current) return
    await window.hl?.diagramDiscard(current.id)
    setCurrent(null)
    setSpec(null)
    const list = await refresh()
    if (list.length === 0) setPhase('empty')
  }

  const generating = phase === 'viewer' && attempt > 0
  const showDiagram = Boolean(current) && (phase === 'preview' || phase === 'viewer' || (phase === 'error' && current))

  return (
    <div className="fixed inset-0 z-50 bg-bg">
      {showDiagram && current ? (
        <iframe
          title={current.title}
          src={`crystdo-diagram://diagram/${encodeURIComponent(current.file)}`}
          sandbox="allow-scripts"
          className="absolute inset-0 h-full w-full border-0 bg-white"
        />
      ) : null}

      {/* 左上角：返回文档 */}
      <div className="absolute top-4 left-4 z-20 flex items-center gap-2">
        <button
          type="button"
          aria-label="返回文档"
          title="返回文档（Esc）"
          onClick={onClose}
          className="flex h-9 w-9 items-center justify-center rounded-full border border-black/5 bg-white/90 text-[#1f2430] shadow-[0_6px_24px_rgba(0,0,0,0.16)] backdrop-blur transition hover:bg-white"
        >
          <Icon name="arrowLeft" className="h-4 w-4" />
        </button>

      </div>

      {/* 右上角：动作 */}
      {showDiagram && current ? (
        <div className="absolute top-16 right-4 z-20 flex items-center gap-2">
          {generating ? (
            <span className="flex h-8 items-center gap-1.5 rounded-full bg-black/45 px-3 text-[11px] text-white/90 backdrop-blur">
              <span className="h-2 w-2 animate-pulse rounded-full bg-accent" />
              生成中{attempt > 1 ? ` · 第 ${attempt} 次修正` : '…'}
            </span>
          ) : null}
          {phase === 'preview' ? (
            <span className="flex h-8 items-center rounded-full bg-amber-100 px-3 text-[11px] font-medium text-amber-900">
              预览中 · 未保存
            </span>
          ) : null}
          <button
            type="button"
            onClick={() => void window.hl?.diagramOpenExternal(current.file)}
            className="flex h-8 items-center rounded-full border border-black/5 bg-white/90 px-3 text-[11.5px] text-[#1f2430] shadow-sm backdrop-blur transition hover:bg-white"
          >
            在浏览器打开
          </button>
          {phase === 'preview' ? (
            <>
              <button
                type="button"
                onClick={() => void discard()}
                className="flex h-8 items-center rounded-full bg-black/40 px-3 text-[11.5px] text-white/85 backdrop-blur transition hover:bg-black/55"
              >
                放弃
              </button>
              <button
                type="button"
                onClick={() => void save()}
                className="flex h-8 items-center rounded-full bg-accent px-4 text-[11.5px] font-medium text-white shadow-md transition hover:brightness-110"
              >
                保存
              </button>
            </>
          ) : null}
        </div>
      ) : null}

      {/* 底部输入框 */}
      {showDiagram ? (
        <div className="absolute bottom-5 left-1/2 z-20 w-[min(680px,calc(100%-160px))] -translate-x-1/2">
          {composerOpen ? (
            <div className="rounded-[20px] border border-line bg-panel/95 p-2 shadow-[0_14px_44px_rgba(0,0,0,0.22)] backdrop-blur">
              <div className="flex items-end gap-2">
                <textarea
                  ref={textareaRef}
                  rows={1}
                  value={feedback}
                  onChange={(e) => setFeedback(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault()
                      void generate(spec ?? undefined)
                    }
                    if (e.key === 'Escape') onClose()
                  }}
                  placeholder="哪里不满意？直接说，比如：把 Redis 放到 API 旁边、别画 Worker"
                  className="max-h-[132px] min-h-[24px] flex-1 resize-none bg-transparent px-2 py-1.5 text-[13px] leading-6 text-fg outline-none placeholder:text-dim"
                />
                <button
                  type="button"
                  aria-label="重新生成"
                  onClick={() => void generate(spec ?? undefined)}
                  disabled={generating}
                  className="mb-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent text-white shadow-sm transition hover:brightness-110 disabled:opacity-50"
                >
                  <Icon name="arrowUp" className="h-4 w-4" />
                </button>
              </div>
              <div className="flex items-center justify-between px-2 pt-0.5 pb-0.5">
                <span className="text-[10px] text-dim">Enter 重新生成 · Shift+Enter 换行 · Esc 返回</span>
                <button
                  type="button"
                  onClick={() => setComposerOpen(false)}
                  className="flex items-center gap-0.5 text-[10px] text-dim hover:text-fg2"
                >
                  <Icon name="chevronDown" className="h-3 w-3" />
                  收起
                </button>
              </div>
            </div>
          ) : (
            <div className="flex justify-center">
              <button
                type="button"
                onClick={() => setComposerOpen(true)}
                className="flex h-8 items-center gap-1.5 rounded-full border border-line bg-panel/95 px-3.5 text-[11.5px] text-fg2 shadow-lg backdrop-blur hover:text-fg"
              >
                对图不满意？点这里改
              </button>
            </div>
          )}
        </div>
      ) : null}

      {/* 空 / 生成中 / 出错 */}
      {phase === 'loading' ? <Center>读取架构图…</Center> : null}

      {phase === 'empty' ? (
        <Center>
          <p className="text-[13px] text-fg">「{docTitle}」还没有架构图</p>
          <p className="mt-1 text-[11px] text-dim">读这篇文档，让模型画一张</p>
          <button
            type="button"
            onClick={() => void generate()}
            className="mt-4 h-9 rounded-full bg-accent px-5 text-[12.5px] font-medium text-white shadow-md hover:brightness-110"
          >
            生成架构图
          </button>
        </Center>
      ) : null}

      {phase === 'generating' ? (
        <Center>
          <p className="text-[13px] text-fg">生成中…</p>
          <p className="mt-1 text-[11px] text-dim">
            {attempt > 1 ? `第 ${attempt} 次尝试（按 archify 的诊断修正布局）` : '模型读文档 → 校验 → 渲染，通常 5～15 秒'}
          </p>
        </Center>
      ) : null}

      {phase === 'error' ? (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/45 p-6 backdrop-blur-sm">
          <div className="w-[520px] rounded-2xl border border-line bg-panel p-5 shadow-2xl">
            <p className="text-[13px] font-medium text-danger">生成失败</p>
            <p className="mt-2 max-h-[180px] overflow-y-auto text-[11px] leading-relaxed text-dim">{error}</p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="h-8 rounded-full border border-line px-3 text-[11.5px] text-fg2 hover:border-line2 hover:text-fg"
              >
                返回文档
              </button>
              <button
                type="button"
                onClick={() => void generate(spec ?? undefined)}
                className="h-8 rounded-full bg-accent px-4 text-[11.5px] font-medium text-white hover:brightness-110"
              >
                重试
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}

function Center({ children }: { children: React.ReactNode }) {
  return <div className="flex h-full flex-col items-center justify-center gap-0.5 text-center">{children}</div>
}
