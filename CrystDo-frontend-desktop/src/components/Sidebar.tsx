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
        deleteSection(id)
        return
      }
      updateSection(id, { title })
      navigate(`/s/${id}`)
    })()
  }

  const handleRename = async (id: string, current: string) => {
    const title = await dialog.prompt({ title: '重命名分区', label: '分区名称', initial: current, confirmText: '保存' })
    if (title) updateSection(id, { title })
  }

  const handleIcon = async (id: string, current: string) => {
    const icon = await dialog.prompt({
      title: '更换图标',
      description: '输入一个 emoji，例如 📕 🧪 🎧',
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
    <aside className="flex w-[212px] shrink-0 flex-col border-r border-line bg-panel">
      {/* 个人资料 */}
      <button
        type="button"
        onClick={() => setProfileOpen(true)}
        className="group mx-1.5 mt-1.5 flex items-center gap-2 rounded-md px-2 py-2 text-left transition-colors hover:bg-panel2"
      >
        <Avatar profile={data.profile} size={26} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1">
            <span className="truncate text-[12.5px] font-semibold text-fg">{data.profile.name}</span>
            <Icon name="edit" className="h-2.5 w-2.5 shrink-0 text-dim opacity-0 group-hover:opacity-100" />
          </div>
          <div className="truncate text-[10.5px] text-dim">@{data.profile.handle || 'handle'}</div>
        </div>
      </button>

      {data.profile.bio && (
        <p className="-mt-0.5 mb-1 line-clamp-2 px-3.5 text-[10.5px] leading-relaxed text-dim" title={data.profile.bio}>
          {data.profile.bio}
        </p>
      )}

      <div className="group/hd mt-2 flex h-6 items-center justify-between px-3.5">
        <span className="text-[10px] font-semibold tracking-[0.1em] text-dim uppercase">分区</span>
        <button
          type="button"
          onClick={handleAdd}
          title="新建分区"
          aria-label="新建分区"
          className="flex h-4 w-4 items-center justify-center rounded text-dim opacity-0 transition-opacity group-hover/hd:opacity-100 hover:bg-panel3 hover:text-fg"
        >
          <Icon name="plus" className="h-3 w-3" />
        </button>
      </div>

      <nav className="min-h-0 flex-1 overflow-y-auto px-1.5 pb-1">
        {data.sections.map((section, index) => {
          const active = section.id === activeSectionId
          const docs = section.children.reduce((sum, node) => sum + countDocs(node), 0)

          return (
            <div
              key={section.id}
              className={cn(
                'group/row flex h-[30px] items-center rounded-md pr-1 transition-colors',
                active ? 'bg-accent-soft' : 'hover:bg-panel2',
              )}
            >
              <button
                type="button"
                onClick={() => navigate(`/s/${section.id}`)}
                className="flex min-w-0 flex-1 items-center gap-2 py-1 pl-2 text-left"
              >
                <span className="w-4 shrink-0 text-center text-[12.5px] leading-none">{section.icon || '📁'}</span>
                <span
                  className={cn(
                    'truncate text-[12.5px]',
                    active ? 'font-medium text-fg' : 'text-fg2 group-hover/row:text-fg',
                  )}
                >
                  {section.title}
                </span>
                <span className="ml-auto shrink-0 pl-1 text-[10.5px] tabular-nums text-dim">{docs}</span>
              </button>

              <div
                className={cn(
                  'shrink-0 transition-opacity',
                  active ? 'opacity-100' : 'opacity-0 group-hover/row:opacity-100 focus-within:opacity-100',
                )}
              >
                <Dropdown
                  triggerLabel={`${section.title} 的操作`}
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
          <p className="px-2 py-3 text-[11px] leading-relaxed text-dim">
            还没有分区，点上面的 + 建一个「算法」开始。
          </p>
        )}
      </nav>

      <div className="border-t border-line p-1.5">
        <button
          type="button"
          onClick={handleAdd}
          className="flex h-7 w-full items-center gap-2 rounded-md px-2 text-[12px] text-dim transition-colors hover:bg-panel2 hover:text-fg"
        >
          <Icon name="plus" className="h-3.5 w-3.5" />
          新建分区
        </button>
      </div>

      {profileOpen && <ProfileDialog open onClose={() => setProfileOpen(false)} />}
    </aside>
  )
}
