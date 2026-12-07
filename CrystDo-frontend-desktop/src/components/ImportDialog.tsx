import { useState } from 'react'
import { Icon } from './ui'

/** 导入 .md 前确认目标目录 */
export function ImportDialog({
  count,
  canUseCurrent,
  onCancel,
  onConfirm,
}: {
  count: number
  canUseCurrent: boolean
  onCancel: () => void
  onConfirm: (mode: 'current' | 'section', remember: boolean) => void
}) {
  const [mode, setMode] = useState<'current' | 'section'>(canUseCurrent ? 'current' : 'section')
  const [remember, setRemember] = useState(false)

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-6">
      <div className="w-[420px] max-w-full rounded-xl border border-line bg-panel p-4 shadow-2xl">
        <div className="flex items-center">
          <span className="text-[13px] font-medium text-fg">导入 {count} 个 Markdown</span>
          <button
            type="button"
            onClick={onCancel}
            aria-label="关闭"
            className="ml-auto text-[14px] leading-none text-dim hover:text-fg"
          >
            ×
          </button>
        </div>
        <p className="mt-1 text-[11px] text-dim">放到哪个目录？</p>

        <div className="mt-3 space-y-1.5">
          <label
            className={`flex cursor-pointer items-start gap-2 rounded-lg border px-2.5 py-2 ${
              mode === 'current' ? 'border-accent/50 bg-accent-soft' : 'border-line hover:border-line2'
            } ${canUseCurrent ? '' : 'pointer-events-none opacity-40'}`}
          >
            <input type="radio" checked={mode === 'current'} onChange={() => setMode('current')} className="mt-0.5" />
            <span>
              <span className="block text-[12px] text-fg">当前目录</span>
              <span className="block text-[10.5px] text-dim">导入到你正在浏览的这个文件夹</span>
            </span>
          </label>

          <label
            className={`flex cursor-pointer items-start gap-2 rounded-lg border px-2.5 py-2 ${
              mode === 'section' ? 'border-accent/50 bg-accent-soft' : 'border-line hover:border-line2'
            }`}
          >
            <input type="radio" checked={mode === 'section'} onChange={() => setMode('section')} className="mt-0.5" />
            <span>
              <span className="block text-[12px] text-fg">分区根目录</span>
              <span className="block text-[10.5px] text-dim">放在这个分区的最外层</span>
            </span>
          </label>
        </div>

        <label className="mt-3 flex items-center gap-2 text-[11px] text-fg2">
          <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
          以后不再询问（默认放进当前目录）
        </label>

        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="h-7 rounded-md border border-line px-3 text-[11.5px] text-fg2 hover:border-line2 hover:text-fg"
          >
            取消
          </button>
          <button
            type="button"
            onClick={() => onConfirm(mode, remember)}
            className="h-7 rounded-md bg-accent px-3 text-[11.5px] font-medium text-white hover:brightness-110"
          >
            导入
          </button>
        </div>
        <p className="mt-3 flex items-center gap-1 text-[10px] text-dim">
          <Icon name="gear" className="h-3 w-3" />
          设置 → 外观 里可以重新开启询问
        </p>
      </div>
    </div>
  )
}
