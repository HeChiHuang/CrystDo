import { useRef, useState } from 'react'
import { useStore } from '../store/StoreContext'
import { useDialog } from './DialogProvider'
import { Dropdown, Icon } from './ui'
import { applyTheme, getStoredTheme } from '../lib/theme'
import type { Theme } from '../lib/theme'
import { downloadJson, normalize } from '../store/storage'

export function TopBar({ onOpenSearch }: { onOpenSearch: () => void }) {
  const { data, replaceAll, resetToSeed } = useStore()
  const dialog = useDialog()
  const [theme, setTheme] = useState<Theme>(() => getStoredTheme())
  const [notice, setNotice] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  const toggleTheme = () => {
    const next: Theme = theme === 'dark' ? 'light' : 'dark'
    setTheme(next)
    applyTheme(next)
  }

  const flash = (message: string) => {
    setNotice(message)
    setTimeout(() => setNotice(''), 2600)
  }

  const handleImport = async (file: File) => {
    try {
      const text = await file.text()
      const parsed = normalize(JSON.parse(text))
      if (!parsed) throw new Error('结构不对')
      const ok = await dialog.confirm({
        title: '导入这份数据？',
        description: `文件里有 ${parsed.sections.length} 个分区。导入会覆盖当前浏览器里的全部内容。`,
        confirmText: '覆盖导入',
        danger: true,
      })
      if (!ok) return
      replaceAll(parsed)
      flash('导入成功')
    } catch {
      flash('导入失败：不是有效的备份文件')
    }
  }

  const handleReset = async () => {
    const ok = await dialog.confirm({
      title: '重置为示例数据？',
      description: '当前所有分区、目录、文档都会被示例内容覆盖，不能撤销。建议先导出备份。',
      confirmText: '重置',
      danger: true,
    })
    if (ok) {
      resetToSeed()
      flash('已重置')
    }
  }

  return (
    <header className="flex h-12 shrink-0 items-center gap-3 border-b border-line bg-surface px-4">
      <button
        type="button"
        onClick={onOpenSearch}
        className="flex h-8 w-full max-w-[380px] items-center gap-2 rounded-lg border border-line bg-surface-2 px-2.5 text-sm text-muted transition-colors hover:border-line-strong hover:text-ink-2"
      >
        <Icon name="search" className="h-3.5 w-3.5" />
        <span className="truncate">搜索文档…</span>
        <kbd className="ml-auto rounded border border-line bg-surface px-1.5 py-0.5 text-[10px] text-muted">
          Ctrl K
        </kbd>
      </button>

      {notice && <span className="text-xs text-warn">{notice}</span>}

      <div className="ml-auto flex items-center gap-1">
        <button
          type="button"
          onClick={toggleTheme}
          title={theme === 'dark' ? '切换到亮色' : '切换到暗色'}
          aria-label="切换主题"
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface-2 hover:text-ink"
        >
          <Icon name={theme === 'dark' ? 'sun' : 'moon'} />
        </button>

        <Dropdown
          triggerLabel="数据管理"
          items={[
            { label: '导入 JSON 备份', icon: 'upload', onSelect: () => fileRef.current?.click() },
            { label: '导出 JSON 备份', icon: 'download', onSelect: () => downloadJson(data) },
            {
              label: '重置为示例数据',
              icon: 'refresh',
              danger: true,
              dividerBefore: true,
              onSelect: () => void handleReset(),
            },
          ]}
        />
      </div>

      <input
        ref={fileRef}
        type="file"
        accept="application/json,.json"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file) void handleImport(file)
          e.target.value = ''
        }}
      />
    </header>
  )
}
