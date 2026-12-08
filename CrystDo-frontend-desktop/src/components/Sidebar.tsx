import { useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useStore } from '../store/StoreContext'
import { useDialog } from './DialogProvider'
import { Avatar } from './Avatar'
import { ProfileDialog } from './ProfileDialog'

import { Dropdown, Icon } from './ui'
import { countDocs } from '../lib/tree'
import { cn } from '../lib/cn'

export function Sidebar({ onCollapse }: { onCollapse: () => void }) {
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
    <aside className="flex w-[212px] shrink-0 flex-col border-r border-line/80 glass-tint bg-panel/55 backdrop-blur-2xl">
      {/* 个人资料 */}
      <div className="mt-1.5 flex items-start gap-1 px-1.5">
        <button
          type="button"
          onClick={() => setProfileOpen(true)}
          className="group flex min-w-0 flex-1 items-center gap-2 rounded-md px-2 py-2 text-left transition-colors hover:bg-panel2"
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
        <button
          type="button"
          onClick={onCollapse}
          title="收起侧栏"
          aria-label="收起侧栏"
          className="mt-1.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-dim transition-colors hover:bg-panel3 hover:text-fg"
        >
          <Icon name="sidebar" className="h-3.5 w-3.5" />
        </button>
      </div>

      {data.profile.bio && (
        <p className="-mt-0.5 mb-1 line-clamp-2 px-3.5 text-[10.5px] leading-relaxed text-dim" title={data.profile.bio}>
          {data.profile.bio}
        </p>
      )}

      {/* 工作台 */}
      <button
        type="button"
        onClick={() => navigate('/')}
        className="mx-1.5 mt-2 flex items-center gap-2 rounded-md px-2.5 py-1.5 text-[12px] text-fg2 transition-colors hover:bg-panel2 hover:text-fg"
      >
        <Icon name="home" className="h-3.5 w-3.5" />
        工作台
      </button>

      {/* 模拟面试入口 */}
      <button
        type="button"
        onClick={() => navigate('/interview')}
        className="mx-1.5 mt-2 flex items-center gap-2.5 rounded-lg border border-accent/30 bg-accent-soft px-2.5 py-2.5 text-left transition-colors hover:border-accent/60 hover:bg-accent/15"
      >
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent text-white shadow-sm">
          <Icon name="book" className="h-4 w-4" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[13px] font-semibold text-fg">模拟面试</span>
          <span className="block truncate text-[10px] text-dim">AI 面试官，按文档出题</span>
        </span>
        <Icon name="chevronRight" className="h-3.5 w-3.5 shrink-0 text-dim" />
      </button>

      {/* 学习计划入口 */}
      <button
        type="button"
        onClick={() => navigate('/plan')}
        className="mx-1.5 mt-1.5 flex items-center gap-2.5 rounded-lg border border-[#8b5cf6]/35 bg-[#8b5cf6]/10 px-2.5 py-2 text-left transition-colors hover:border-[#8b5cf6]/60"
      >
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#8b5cf6] text-white">
          <Icon name="calendar" className="h-4 w-4" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[12.5px] font-semibold text-fg">学习计划</span>
          <span className="block truncate text-[10px] text-dim">按日期安排今天学什么</span>
        </span>
        <Icon name="chevronRight" className="h-3.5 w-3.5 shrink-0 text-dim" />
      </button>

      {/* 简历入口 */}
      <button
        type="button"
        onClick={() => navigate('/resume-spike')}
        className="mx-1.5 mt-1.5 flex items-center gap-2.5 rounded-lg border border-warn/30 bg-warn/10 px-2.5 py-2 text-left transition-colors hover:border-warn/60"
      >
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-warn text-white">
          <Icon name="file" className="h-4 w-4" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[12.5px] font-semibold text-fg">简历</span>
          <span className="block truncate text-[10px] text-dim">自由排版 · 一页 PDF</span>
        </span>
        <Icon name="chevronRight" className="h-3.5 w-3.5 shrink-0 text-dim" />
      </button>

      {/* CodeTop 题源入口 */}
      <button
        type="button"
        onClick={() => navigate('/codetop')}
        className="mx-1.5 mt-1.5 flex items-center gap-2.5 rounded-lg border border-[#0ea5e9]/35 bg-[#0ea5e9]/10 px-2.5 py-2 text-left transition-colors hover:border-[#0ea5e9]/60"
      >
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#0ea5e9] text-white">
          <Icon name="graph" className="h-4 w-4" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[12.5px] font-semibold text-fg">CodeTop</span>
          <span className="block truncate text-[10px] text-dim">高频题 · 记掌握度</span>
        </span>
        <Icon name="chevronRight" className="h-3.5 w-3.5 shrink-0 text-dim" />
      </button>

      {/* 复习入口 */}
      <button
        type="button"
        onClick={() => navigate('/recall')}
        className="mx-1.5 mt-1.5 flex items-center gap-2.5 rounded-lg border border-[#22d3ee]/30 bg-[#22d3ee]/10 px-2.5 py-2 text-left transition-colors hover:border-[#22d3ee]/60"
      >
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#0e7490] text-white">
          <Icon name="book" className="h-4 w-4" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[12.5px] font-semibold text-fg">复习</span>
          <span className="block truncate text-[10px] text-dim">主动回忆 · 间隔复习</span>
        </span>
        <Icon name="chevronRight" className="h-3.5 w-3.5 shrink-0 text-dim" />
      </button>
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
