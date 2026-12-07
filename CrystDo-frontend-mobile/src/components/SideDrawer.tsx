import { useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useStore } from '../store/StoreContext'
import { useDialog } from './DialogProvider'
import { Avatar } from './Avatar'
import { ProfileDialog } from './ProfileDialog'
import { Dropdown, Icon } from './ui'
import type { IconName } from './ui'
import { countDocs } from '../lib/tree'
import { cn } from '../lib/cn'
import { applyTheme, getStoredTheme } from '../lib/theme'
import type { Theme } from '../lib/theme'
import { normalize, shareJson } from '../store/storage'

/**
 * 左侧抽屉：分区导航 + 个人资料 + 数据管理。
 * 手机上它是唯一的一级导航，替代桌面端的 Sidebar + TopBar。
 */
export function SideDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { data, addSection, updateSection, deleteSection, moveSection, replaceAll, resetToSeed } =
    useStore()
  const dialog = useDialog()
  const navigate = useNavigate()
  const location = useLocation()

  const [profileOpen, setProfileOpen] = useState(false)
  const [theme, setTheme] = useState<Theme>(() => getStoredTheme())
  const [notice, setNotice] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  const activeSectionId = location.pathname.match(/^\/s\/([^/]+)/)?.[1] ?? ''

  const flash = (message: string) => {
    setNotice(message)
    setTimeout(() => setNotice(''), 2600)
  }

  /* ---------------- 分区 ---------------- */

  const handleAdd = () => {
    const id = addSection()
    void (async () => {
      const title = await dialog.prompt({
        title: '新建分区',
        label: '分区名称',
        placeholder: '例如：论文 / 英语 / 面经',
        confirmText: '创建',
      })
      if (title === null) {
        // 取消就把刚建的空分区撤掉
        deleteSection(id)
        return
      }
      updateSection(id, { title })
      navigate(`/s/${id}`)
    })()
  }

  const handleRename = async (id: string, current: string) => {
    const title = await dialog.prompt({
      title: '重命名分区',
      label: '分区名称',
      initial: current,
      confirmText: '保存',
    })
    if (title) updateSection(id, { title })
  }

  const handleIcon = async (id: string, current: string) => {
    const icon = await dialog.prompt({
      title: '更换图标',
      description: '直接输入一个 emoji 就行，比如 📕 🧪 🎧',
      label: '图标',
      initial: current,
      confirmText: '保存',
    })
    if (icon) updateSection(id, { icon })
  }

  const handleDelete = async (id: string, title: string, docs: number) => {
    const ok = await dialog.confirm({
      title: `删除分区「${title}」？`,
      description: docs > 0 ? `这个分区下的 ${docs} 篇文档会一起删掉，不能撤销。` : '这个分区还是空的。',
      confirmText: '删除',
      danger: true,
    })
    if (!ok) return
    deleteSection(id)
    if (activeSectionId === id) navigate('/')
  }

  /* ---------------- 数据 ---------------- */

  const toggleTheme = () => {
    const next: Theme = theme === 'dark' ? 'light' : 'dark'
    setTheme(next)
    applyTheme(next)
  }

  const handleBackup = async () => {
    const result = await shareJson(data)
    if (result === 'shared') flash('已导出备份')
    else if (result === 'downloaded') flash('已下载备份文件')
  }

  const handleImport = async (file: File) => {
    try {
      const text = await file.text()
      const parsed = normalize(JSON.parse(text))
      if (!parsed) throw new Error('结构不对')
      const ok = await dialog.confirm({
        title: '导入这份数据？',
        description: `文件里有 ${parsed.sections.length} 个分区。导入会覆盖这台设备上的全部内容。`,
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
    if (!ok) return
    resetToSeed()
    flash('已重置')
  }

  return (
    <>
      <div className={cn('fixed inset-0 z-50', open ? '' : 'pointer-events-none')}>
        {/* 背景遮罩 */}
        <div
          onClick={onClose}
          aria-hidden="true"
          className={cn(
            'absolute inset-0 bg-black/50 transition-opacity duration-200',
            open ? 'opacity-100' : 'opacity-0',
          )}
        />

        <aside
          aria-hidden={!open}
          aria-label="分区列表"
          className={cn(
            'pt-safe pb-safe absolute inset-y-0 left-0 flex w-[86%] max-w-[330px] flex-col bg-surface shadow-2xl transition-transform duration-200 ease-out',
            open ? 'translate-x-0' : '-translate-x-full',
          )}
        >
          <div className="flex h-12 shrink-0 items-center justify-between px-4">
            <span className="flex items-center gap-1.5 text-[12px] font-semibold tracking-[0.14em] text-muted uppercase">
              <img src="/icons/mark-64.png" alt="" className="h-4 w-4 rounded-[5px]" />
              CrystDo
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭"
              className="-mr-2 flex h-10 w-10 items-center justify-center rounded-lg text-muted active:bg-surface-2"
            >
              <Icon name="x" className="h-4 w-4" />
            </button>
          </div>

          {/* 个人资料 */}
          <button
            type="button"
            onClick={() => setProfileOpen(true)}
            className="mx-2 mb-2 flex items-center gap-3 rounded-xl border border-line bg-surface-2/60 p-3 text-left active:bg-surface-3"
          >
            <Avatar profile={data.profile} size={44} />
            <div className="min-w-0 flex-1">
              <div className="truncate text-[15px] font-semibold text-ink">{data.profile.name}</div>
              <div className="truncate text-[12px] text-muted">@{data.profile.handle || 'handle'}</div>
            </div>
            <Icon name="edit" className="h-3.5 w-3.5 shrink-0 text-muted" />
          </button>

          <div className="flex items-center justify-between px-4 pt-1 pb-1.5">
            <span className="text-[11px] font-medium tracking-[0.12em] text-muted uppercase">分区</span>
            <span className="text-[11px] text-muted">{data.sections.length}</span>
          </div>

          {/* 分区列表 */}
          <nav className="min-h-0 flex-1 space-y-0.5 overflow-y-auto px-2 pb-2">
            {data.sections.map((section, index) => {
              const active = section.id === activeSectionId
              const docs = section.children.reduce((sum, node) => sum + countDocs(node), 0)

              return (
                <div
                  key={section.id}
                  className={cn(
                    'flex items-center gap-1 rounded-lg pr-1 transition-colors',
                    active ? 'bg-accent-soft' : 'active:bg-surface-2',
                  )}
                >
                  <button
                    type="button"
                    onClick={() => {
                      navigate(`/s/${section.id}`)
                      onClose()
                    }}
                    className="flex min-h-11 min-w-0 flex-1 items-center gap-2.5 py-2 pl-2.5 text-left"
                  >
                    <span className="text-base leading-none">{section.icon || '📁'}</span>
                    <span
                      className={cn(
                        'truncate text-[14.5px]',
                        active ? 'font-medium text-ink' : 'text-ink-2',
                      )}
                    >
                      {section.title}
                    </span>
                    <span className="ml-auto shrink-0 pr-1 text-[11px] tabular-nums text-muted">
                      {docs}
                    </span>
                  </button>

                  <Dropdown
                    triggerLabel={`${section.title} 的更多操作`}
                    items={[
                      {
                        label: '重命名',
                        icon: 'edit',
                        onSelect: () => void handleRename(section.id, section.title),
                      },
                      {
                        label: '更换图标',
                        icon: 'tag',
                        onSelect: () => void handleIcon(section.id, section.icon),
                      },
                      {
                        label: '上移',
                        icon: 'arrowUp',
                        dividerBefore: true,
                        disabled: index === 0,
                        onSelect: () => moveSection(section.id, -1),
                      },
                      {
                        label: '下移',
                        icon: 'arrowDown',
                        disabled: index === data.sections.length - 1,
                        onSelect: () => moveSection(section.id, 1),
                      },
                      {
                        label: '删除分区',
                        icon: 'trash',
                        danger: true,
                        dividerBefore: true,
                        onSelect: () => void handleDelete(section.id, section.title, docs),
                      },
                    ]}
                  />
                </div>
              )
            })}

            {data.sections.length === 0 && (
              <p className="px-2.5 py-4 text-[12px] leading-relaxed text-muted">
                还没有分区。新建一个「算法」，把刷题笔记丢进去。
              </p>
            )}
          </nav>

          {/* 底部：新建 + 数据管理 */}
          <div className="shrink-0 border-t border-line p-2">
            <button
              type="button"
              onClick={handleAdd}
              className="mb-1 flex h-11 w-full items-center gap-2.5 rounded-lg px-3 text-[14px] text-ink active:bg-surface-2"
            >
              <Icon name="plus" className="h-4 w-4" />
              新建分区
            </button>

            <div className="grid grid-cols-4 gap-1">
              <ToolButton
                icon={theme === 'dark' ? 'sun' : 'moon'}
                label={theme === 'dark' ? '亮色' : '暗色'}
                onClick={toggleTheme}
              />
              <ToolButton icon="upload" label="导入" onClick={() => fileRef.current?.click()} />
              <ToolButton icon="download" label="备份" onClick={() => void handleBackup()} />
              <ToolButton icon="refresh" label="重置" onClick={() => void handleReset()} danger />
            </div>

            <p className="px-2 pt-2 pb-1 text-[11px] leading-relaxed text-muted">
              数据只存在这台设备上。换设备、清缓存之前先点「备份」导出。
            </p>
          </div>
        </aside>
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

      {notice && (
        <div className="pointer-events-none fixed inset-x-0 bottom-8 z-[60] flex justify-center px-6">
          <span className="rounded-full bg-ink px-4 py-2 text-[12.5px] text-canvas shadow-lg">
            {notice}
          </span>
        </div>
      )}

      {profileOpen && <ProfileDialog open onClose={() => setProfileOpen(false)} />}
    </>
  )
}

function ToolButton({
  icon,
  label,
  onClick,
  danger,
}: {
  icon: IconName
  label: string
  onClick: () => void
  danger?: boolean
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'flex h-14 flex-col items-center justify-center gap-1 rounded-lg text-[11px] active:bg-surface-2',
        danger ? 'text-danger' : 'text-ink-2',
      )}
    >
      <Icon name={icon} className="h-[18px] w-[18px]" />
      {label}
    </button>
  )
}
