import { useEffect, useRef, useState } from 'react'
import { useStore } from '../store/StoreContext'
import { useDialog } from './DialogProvider'
import { Dropdown, Icon } from './ui'
import type { MenuItem } from './ui'
import { applyTheme, getStoredTheme } from '../lib/theme'
import type { Theme } from '../lib/theme'
import { downloadJson, normalize } from '../store/storage'
import { cn } from '../lib/cn'
import SettingsDialog from './SettingsDialog'

/**
 * 自绘标题栏。
 * 左边是应用标识，中间是搜索，右边是窗口按钮（跟 Windows 11 一样贴边、46px 宽）。
 * 整条是拖拽区，交互元素用 no-drag 摘出来。
 */
export function TitleBar({ onOpenSearch }: { onOpenSearch: () => void }) {
  const { data, replaceAll, resetToSeed, dataPath } = useStore()
  const dialog = useDialog()
  const [theme, setTheme] = useState<Theme>(() => getStoredTheme())
  const [maximized, setMaximized] = useState(false)
  const [notice, setNotice] = useState('')
  const [settingsOpen, setSettingsOpen] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const bridge = window.hl
    if (!bridge) return
    void bridge.isMaximized().then(setMaximized)
    return bridge.onMaximizedChange(setMaximized)
  }, [])

  const toggleTheme = () => {
    const next: Theme = theme === 'dark' ? 'light' : 'dark'
    setTheme(next)
    applyTheme(next)
  }

  const flash = (message: string) => {
    setNotice(message)
    setTimeout(() => setNotice(''), 2400)
  }

  const handleImport = async (file: File) => {
    try {
      const parsed = normalize(JSON.parse(await file.text()))
      if (!parsed) throw new Error('结构不对')
      const ok = await dialog.confirm({
        title: '导入这份数据？',
        description: `文件里有 ${parsed.sections.length} 个分区。导入会覆盖当前的全部内容。`,
        confirmText: '覆盖导入',
        danger: true,
      })
      if (!ok) return
      replaceAll(parsed)
      flash('已导入')
    } catch {
      flash('导入失败：不是有效的备份文件')
    }
  }

  const handleReset = async () => {
    const ok = await dialog.confirm({
      title: '重置为示例数据？',
      description: '当前所有分区、目录、文档都会被示例内容覆盖，不能撤销。',
      confirmText: '重置',
      danger: true,
    })
    if (ok) {
      resetToSeed()
      flash('已重置')
    }
  }

  const menuItems: MenuItem[] = [
    { label: '导入 JSON 备份', icon: 'upload', onSelect: () => fileRef.current?.click() },
    { label: '导出 JSON 备份', icon: 'download', onSelect: () => downloadJson(data) },
    {
      label: '重置为示例数据',
      icon: 'refresh',
      danger: true,
      dividerBefore: true,
      onSelect: () => void handleReset(),
    },
    {
      label: '模型设置…',
      icon: 'gear',
      dividerBefore: true,
      onSelect: () => setSettingsOpen(true),
    },
    {
      label: '打开数据目录',
      icon: 'folder',
      dividerBefore: true,
      onSelect: () => void window.hl?.openDataDir(),
    },
  ]

  return (
    <>
      <header className="drag flex h-9 shrink-0 items-center border-b border-line bg-panel pr-0 pl-3">
      {/* 应用标识 */}
      <div className="flex items-center gap-2">
        <div
          className="flex h-[17px] w-[17px] items-center justify-center rounded-[5px] text-[10px] font-bold text-white"
          style={{ backgroundImage: 'linear-gradient(135deg, #4d6bfe, #8b5cff)' }}
        >
          C
        </div>
        <span className="text-[12px] font-semibold tracking-tight text-fg2" title={dataPath || undefined}>
          CrystDo
        </span>
      </div>

      {/* 搜索 */}
      <div className="no-drag mx-3 flex flex-1 justify-center">
        <button
          type="button"
          onClick={onOpenSearch}
          className="flex h-[26px] w-full max-w-[360px] items-center gap-2 rounded-md border border-line bg-bg px-2 text-[12px] text-dim transition-colors hover:border-line2 hover:text-fg2"
        >
          <Icon name="search" className="h-3.5 w-3.5" />
          <span className="truncate">搜索文档、标签…</span>
          <kbd className="ml-auto rounded border border-line px-1 text-[10px] text-dim">Ctrl K</kbd>
        </button>
      </div>

      {notice && <span className="no-drag mr-2 text-[11px] text-warn">{notice}</span>}

      {/* 右侧操作 + 窗口按钮 */}
      <div className="no-drag ml-auto flex items-center">
        <button
          type="button"
          onClick={toggleTheme}
          title={theme === 'dark' ? '切换到亮色' : '切换到暗色'}
          aria-label="切换主题"
          className="mr-1 inline-flex h-6 w-6 items-center justify-center rounded-md text-dim transition-colors hover:bg-panel3 hover:text-fg"
        >
          <Icon name={theme === 'dark' ? 'sun' : 'moon'} className="h-3.5 w-3.5" />
        </button>

        <Dropdown triggerLabel="数据与设置" items={menuItems} className="mr-1" />

        <div className="ml-1 flex items-center">
          <WinButton label="最小化" onClick={() => window.hl?.minimize()}>
            <Icon name="winMin" className="h-3.5 w-3.5" strokeWidth={1.2} />
          </WinButton>
          <WinButton label={maximized ? '还原' : '最大化'} onClick={() => window.hl?.toggleMaximize()}>
            <Icon name={maximized ? 'winRestore' : 'winMax'} className="h-3 w-3" strokeWidth={1.2} />
          </WinButton>
          <WinButton label="关闭" danger onClick={() => window.hl?.close()}>
            <Icon name="winClose" className="h-3.5 w-3.5" strokeWidth={1.2} />
          </WinButton>
        </div>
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

      {/* 数据目录见「⋯ → 打开数据目录」 */}
      </header>

      {settingsOpen ? <SettingsDialog onClose={() => setSettingsOpen(false)} /> : null}
    </>
  )
}

function WinButton({
  label,
  onClick,
  danger,
  children,
}: {
  label: string
  onClick: () => void
  danger?: boolean
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className={cn(
        'flex h-9 w-[46px] items-center justify-center text-fg2 transition-colors',
        danger ? 'hover:bg-[#e81123] hover:text-white' : 'hover:bg-panel3',
      )}
    >
      {children}
    </button>
  )
}
