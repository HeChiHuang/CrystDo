import { useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useStore } from '../store/StoreContext'
import { useDialog } from './DialogProvider'
import { Avatar } from './Avatar'
import { ProfileDialog } from './ProfileDialog'
import { Dropdown, Icon } from './ui'
import { countDocs } from '../lib/tree'
import { cn } from '../lib/cn'

export function Sidebar() {
  const { data, addSection, updateSection, deleteSection, moveSection } = useStore()
  const dialog = useDialog()
  const navigate = useNavigate()
  const location = useLocation()
  const [profileOpen, setProfileOpen] = useState(false)

  const activeSectionId = location.pathname.match(/^\/s\/([^/]+)/)?.[1] ?? ''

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
        // 取消就撤掉刚建的空分区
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

  return (
    <aside className="flex w-[272px] shrink-0 flex-col border-r border-line bg-surface">
      {/* 个人资料 */}
      <button
        type="button"
        onClick={() => setProfileOpen(true)}
        className="group flex flex-col gap-3 px-4 pt-5 pb-4 text-left transition-colors hover:bg-surface-2/60"
      >
        <div className="flex items-center gap-3">
          <Avatar profile={data.profile} size={46} className="ring-2 ring-line" />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-[15px] font-semibold text-ink">{data.profile.name}</span>
              <Icon
                name="edit"
                className="h-3 w-3 text-muted opacity-0 transition-opacity group-hover:opacity-100"
              />
            </div>
            <div className="truncate text-xs text-muted">@{data.profile.handle || 'handle'}</div>
          </div>
        </div>
        <p className="line-clamp-2 text-xs leading-relaxed text-muted">
          {data.profile.bio || '点这里写一句签名'}
        </p>
      </button>

      <div className="flex items-center justify-between px-4 pb-1.5">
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
                'group flex items-center gap-1 rounded-lg pr-1 transition-colors',
                active ? 'bg-accent-soft' : 'hover:bg-surface-2',
              )}
            >
              <button
                type="button"
                onClick={() => navigate(`/s/${section.id}`)}
                className="flex min-w-0 flex-1 items-center gap-2.5 py-2 pl-2.5 text-left"
              >
                <span className="text-base leading-none">{section.icon || '📁'}</span>
                <span
                  className={cn(
                    'truncate text-sm',
                    active ? 'font-medium text-ink' : 'text-ink-2 group-hover:text-ink',
                  )}
                >
                  {section.title}
                </span>
                <span className="ml-auto shrink-0 pr-1 text-[11px] tabular-nums text-muted">{docs}</span>
              </button>

              <div
                className={cn(
                  'shrink-0 transition-opacity',
                  active ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 focus-within:opacity-100',
                )}
              >
                <Dropdown
                  triggerLabel={`${section.title} 的更多操作`}
                  items={[
                    { label: '重命名', icon: 'edit', onSelect: () => void handleRename(section.id, section.title) },
                    { label: '更换图标', icon: 'tag', onSelect: () => void handleIcon(section.id, section.icon) },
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
            </div>
          )
        })}

        {data.sections.length === 0 && (
          <p className="px-2.5 py-4 text-xs leading-relaxed text-muted">
            还没有分区。新建一个「算法」，把刷题笔记丢进去。
          </p>
        )}
      </nav>

      {/* 底部 */}
      <div className="border-t border-line p-2.5">
        <button
          type="button"
          onClick={handleAdd}
          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-sm text-muted transition-colors hover:bg-surface-2 hover:text-ink"
        >
          <Icon name="plus" className="h-4 w-4" />
          新建分区
        </button>
      </div>

      {profileOpen && <ProfileDialog open onClose={() => setProfileOpen(false)} />}
    </aside>
  )
}
