import { useEffect } from 'react'

/**
 * 架构图面板：archify 产出的自包含 HTML 放在沙箱 iframe 里跑。
 *
 * - sandbox="allow-scripts" 但不给 allow-same-origin：origin 变成 opaque，
 *   图里的脚本能跑，但拿不到 window.hl、localStorage 和父页面 DOM
 * - HTML 通过主进程注册的 crystdo-diagram:// 只读协议加载，源目录是 data/diagrams
 */
export default function DiagramPanel({
  diagram,
  docTitle,
  onClose,
}: {
  diagram: DiagramMeta | null
  docTitle: string
  onClose: () => void
}) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-bg">
      <header className="flex h-11 shrink-0 items-center gap-3 border-b border-line px-4">
        <span className="text-[12.5px] font-medium text-fg">{diagram?.title ?? '架构图'}</span>
        {diagram ? (
          <span className="rounded bg-panel2 px-1.5 py-0.5 text-[10px] text-dim">archify</span>
        ) : null}
        <span className="hidden text-[10.5px] text-dim sm:inline">
          交互式 HTML · 在沙箱 iframe 中运行
        </span>
        <div className="ml-auto flex items-center gap-1.5">
          {diagram ? (
            <button
              type="button"
              onClick={() => void window.hl?.diagramOpenExternal(diagram.file)}
              className="inline-flex h-6 items-center rounded-md border border-line px-2 text-[11px] text-fg2 transition-colors hover:border-line2 hover:text-fg"
            >
              在浏览器打开
            </button>
          ) : null}
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-6 items-center rounded-md border border-line px-2 text-[11px] text-fg2 transition-colors hover:border-line2 hover:text-fg"
          >
            关闭 Esc
          </button>
        </div>
      </header>

      {diagram ? (
        <iframe
          title={diagram.title}
          src={`crystdo-diagram://diagram/${encodeURIComponent(diagram.file)}`}
          sandbox="allow-scripts"
          className="min-h-0 w-full flex-1 border-0 bg-white"
        />
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center gap-1.5 text-[12px] text-dim">
          <p>「{docTitle}」还没有架构图</p>
          <p className="text-[10.5px]">生成功能下一步接入（archify spec → HTML）</p>
        </div>
      )}
    </div>
  )
}
