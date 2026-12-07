import { useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useStore } from '../store/StoreContext'
import { useDialog } from './DialogProvider'
import { Dropdown, Icon } from './ui'
import type { MenuItem } from './ui'
import { PROGRESS_META } from '../types'
import type { DocNode, FolderNode, TreeNode } from '../types'
import { childrenOf, collectTags, countDocs, flattenDocs, resolveFolders } from '../lib/tree'
import { excerpt } from '../lib/md'
import { relativeTime } from '../lib/format'
import { cn } from '../lib/cn'

/** 分区 / 目录的内容列表。手机上一律用「行」而不是卡片，点击区域更大。 */
export function BrowsePage() {
  const params = useParams()
  const sectionId = params.sectionId ?? ''
  const splat = params['*'] ?? ''
  const folderIds = useMemo(() => splat.split('/').filter(Boolean), [splat])

  const { data, addFolder, addDoc, renameNode, deleteNode, moveNode, setContent } = useStore()
  const dialog = useDialog()
  const navigate = useNavigate()
  const [activeTag, setActiveTag] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  const section = data.sections.find((s) => s.id === sectionId)

  const folders = useMemo(
    () => (section ? resolveFolders(section, folderIds) : null),
    [section, folderIds],
  )

  if (!section) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 px-8 pt-32 text-center text-[13px] text-muted">
        <p>这个分区不存在，可能已经被删掉了。</p>
        <Link to="/" className="text-accent">
          回到首页
        </Link>
      </div>
    )
  }

  if (!folders) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 px-8 pt-32 text-center text-[13px] text-muted">
        <p>这个目录不存在。</p>
        <Link to={`/s/${section.id}`} className="text-accent">
          回到「{section.title}」
        </Link>
      </div>
    )
  }

  const children = childrenOf(section, folders)
  const currentTitle = folders.length > 0 ? folders[folders.length - 1].title : section.title
  const totalDocs = children.reduce((sum, n) => sum + countDocs(n), 0)
  const tags = collectTags(section).slice(0, 10)

  const taggedDocs = activeTag
    ? flattenDocs([section]).filter(({ doc }) => doc.tags.includes(activeTag))
    : null

  const openFolder = (folder: FolderNode) => {
    navigate(`/s/${section.id}/f/${[...folderIds, folder.id].join('/')}`)
  }

  const openDoc = (doc: DocNode) => {
    navigate(`/s/${section.id}/d/${doc.id}`)
  }

  const handleNewFolder = async () => {
    const id = addFolder(section.id, folderIds)
    const title = await dialog.prompt({
      title: '新建目录',
      description: '目录可以无限嵌套，用来分组同类文档。',
      label: '目录名称',
      placeholder: '例如：动态规划 / 面经 / 周报',
      confirmText: '创建',
    })
    if (title === null) {
      deleteNode(section.id, id)
      return
    }
    renameNode(section.id, id, title)
  }

  const handleNewDoc = async () => {
    const id = addDoc(section.id, folderIds)
    const title = await dialog.prompt({
      title: '新建文档',
      description: '建好之后点右上角「编辑」就能写 Markdown。',
      label: '文档标题',
      placeholder: '例如：并查集入门',
      confirmText: '创建',
    })
    if (title === null) {
      deleteNode(section.id, id)
      return
    }
    renameNode(section.id, id, title)
    navigate(`/s/${section.id}/d/${id}`)
  }

  /** 把本地 .md 文件导入当前目录：标题优先取文件里的一级标题，取不到就用文件名 */
  const handleImportFiles = async (files: File[]) => {
    let count = 0
    for (const file of files) {
      const text = await file.text()
      if (!text.trim()) continue
      const id = addDoc(section.id, folderIds)
      const heading = text.match(/^\s{0,3}#\s+(.+)$/m)?.[1]?.trim()
      const baseName = file.name.replace(/\.(md|markdown|txt)$/i, '')
      renameNode(section.id, id, heading || baseName || '未命名文档')
      setContent(id, text)
      count += 1
    }
    if (count > 0) setActiveTag(null)
  }

  const handleRename = async (node: TreeNode) => {
    const title = await dialog.prompt({
      title: node.type === 'folder' ? '重命名目录' : '重命名文档',
      label: '名称',
      initial: node.title,
      confirmText: '保存',
    })
    if (title) renameNode(section.id, node.id, title)
  }

  const handleDelete = async (node: TreeNode) => {
    const docs = countDocs(node)
    const ok = await dialog.confirm({
      title: `删除「${node.title}」？`,
      description:
        node.type === 'folder'
          ? `这个目录和它下面的 ${docs} 篇文档会一起删除，不能撤销。`
          : '这篇文档会被删除，不能撤销。',
      confirmText: '删除',
      danger: true,
    })
    if (ok) deleteNode(section.id, node.id)
  }

  const menuFor = (node: TreeNode, index: number): MenuItem[] => [
    { label: '重命名', icon: 'edit', onSelect: () => void handleRename(node) },
    {
      label: '上移',
      icon: 'arrowUp',
      dividerBefore: true,
      disabled: index === 0,
      onSelect: () => moveNode(section.id, node.id, -1),
    },
    {
      label: '下移',
      icon: 'arrowDown',
      disabled: index === children.length - 1,
      onSelect: () => moveNode(section.id, node.id, 1),
    },
    {
      label: '删除',
      icon: 'trash',
      danger: true,
      dividerBefore: true,
      onSelect: () => void handleDelete(node),
    },
  ]

  return (
    <div className="mx-auto w-full max-w-[720px] px-4 pt-3 pb-16">
      {/* 面包屑：上一层可点，方便从深层目录退出去 */}
      <nav aria-label="位置" className="flex flex-wrap items-center gap-1 text-[13px] text-muted">
        <Link to={`/s/${section.id}`} className="inline-flex items-center gap-1 py-1">
          <span>{section.icon || '📁'}</span>
          {section.title}
        </Link>
        {folders.map((folder, i) => (
          <span key={folder.id} className="flex items-center gap-1">
            <Icon name="chevronRight" className="h-3 w-3 opacity-50" />
            {i === folders.length - 1 ? (
              <span className="text-ink-2">{folder.title}</span>
            ) : (
              <Link
                to={`/s/${section.id}/f/${folders
                  .slice(0, i + 1)
                  .map((f) => f.id)
                  .join('/')}`}
                className="py-1"
              >
                {folder.title}
              </Link>
            )}
          </span>
        ))}
      </nav>

      {/* 标题 + 操作 */}
      <div className="mt-2 flex items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="truncate text-[22px] font-semibold tracking-tight text-ink">
            {currentTitle}
          </h1>
          <p className="mt-0.5 text-[12.5px] text-muted">
            {children.length} 个条目 · {totalDocs} 篇文档
            {activeTag && ` · 标签「${activeTag}」`}
          </p>
        </div>
      </div>

      <div className="mt-3 flex items-center gap-2">
        <button
          type="button"
          onClick={() => void handleNewDoc()}
          className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-accent px-3 text-[14px] font-medium text-[color:var(--hl-canvas)] active:brightness-95"
        >
          <Icon name="plus" className="h-4 w-4" />
          新建文档
        </button>
        <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-line bg-surface-2">
          <Dropdown
            triggerLabel="更多操作"
            items={[
              { label: '新建目录', icon: 'folder', onSelect: () => void handleNewFolder() },
              { label: '导入 .md 文件', icon: 'upload', onSelect: () => fileRef.current?.click() },
            ]}
          />
        </div>
      </div>

      <input
        ref={fileRef}
        type="file"
        accept=".md,.markdown,.txt,text/markdown"
        multiple
        className="hidden"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? [])
          if (files.length > 0) void handleImportFiles(files)
          e.target.value = ''
        }}
      />

      {/* 标签筛选：横向滚动，不换行挤成两排 */}
      {tags.length > 0 && (
        <div className="-mx-4 mt-3 overflow-x-auto px-4">
          <div className="flex w-max items-center gap-1.5">
            <Chip active={activeTag === null} onClick={() => setActiveTag(null)}>
              全部
            </Chip>
            {tags.map((t) => (
              <Chip
                key={t.tag}
                active={activeTag === t.tag}
                onClick={() => setActiveTag((cur) => (cur === t.tag ? null : t.tag))}
              >
                {t.tag}
                <span className="ml-1 opacity-55">{t.count}</span>
              </Chip>
            ))}
          </div>
        </div>
      )}

      {/* 内容 */}
      <div className="mt-3">
        {taggedDocs ? (
          <TaggedList items={taggedDocs} onOpen={(secId, doc) => navigate(`/s/${secId}/d/${doc.id}`)} />
        ) : children.length === 0 ? (
          <EmptyState onNewDoc={() => void handleNewDoc()} onNewFolder={() => void handleNewFolder()} />
        ) : (
          <div className="overflow-hidden rounded-xl border border-line bg-surface">
            {children.map((node, index) =>
              node.type === 'folder' ? (
                <FolderRow
                  key={node.id}
                  folder={node}
                  menu={menuFor(node, index)}
                  onOpen={() => openFolder(node)}
                />
              ) : (
                <DocRow
                  key={node.id}
                  doc={node}
                  content={data.contents[node.id] ?? ''}
                  menu={menuFor(node, index)}
                  onOpen={() => openDoc(node)}
                />
              ),
            )}
          </div>
        )}
      </div>
    </div>
  )
}

function Chip({
  active,
  onClick,
  children,
}: {
  active: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'rounded-full border px-3 py-1.5 text-[12.5px] whitespace-nowrap transition-colors',
        active
          ? 'border-accent/50 bg-accent-soft text-accent-ink'
          : 'border-line text-muted active:bg-surface-2',
      )}
    >
      {children}
    </button>
  )
}

/* ---------------- 行 ---------------- */

function RowShell({
  children,
  onOpen,
  menu,
}: {
  children: React.ReactNode
  onOpen: () => void
  menu: MenuItem[]
}) {
  return (
    <div className="flex items-stretch border-b border-line last:border-b-0">
      <div
        role="button"
        tabIndex={0}
        onClick={onOpen}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            onOpen()
          }
        }}
        className="flex min-h-[58px] min-w-0 flex-1 items-center gap-3 py-2.5 pl-3 active:bg-surface-2"
      >
        {children}
      </div>
      {/* 菜单按钮常显：触屏没有 hover，藏起来就等于没有 */}
      <div className="flex shrink-0 items-center pr-1" onClick={(e) => e.stopPropagation()}>
        <Dropdown items={menu} />
      </div>
    </div>
  )
}

function FolderRow({
  folder,
  menu,
  onOpen,
}: {
  folder: FolderNode
  menu: MenuItem[]
  onOpen: () => void
}) {
  const docs = countDocs(folder)

  return (
    <RowShell menu={menu} onOpen={onOpen}>
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent">
        <Icon name="folder" className="h-4 w-4" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="truncate text-[15px] text-ink">{folder.title}</div>
        <div className="truncate text-[12px] text-muted">
          {folder.children.length} 个条目 · {docs} 篇文档
        </div>
      </div>
      <Icon name="chevronRight" className="h-4 w-4 shrink-0 text-muted" />
    </RowShell>
  )
}

function DocRow({
  doc,
  content,
  menu,
  onOpen,
}: {
  doc: DocNode
  content: string
  menu: MenuItem[]
  onOpen: () => void
}) {
  const meta = PROGRESS_META[doc.progress]

  return (
    <RowShell menu={menu} onOpen={onOpen}>
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-surface-2 text-ink-2">
        <Icon name="file" className="h-4 w-4" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="truncate text-[15px] text-ink">{doc.title}</div>
        <div className="truncate text-[12px] text-muted">
          {excerpt(content, 40) || '还没有内容'}
        </div>
        <div className="mt-0.5 flex items-center gap-2">
          <ProgressDot progress={doc.progress} />
          <span className="text-[11px] text-muted">{meta.label}</span>
          <span className="text-[11px] text-muted">· {relativeTime(doc.updatedAt)}</span>
        </div>
      </div>
    </RowShell>
  )
}

export function ProgressDot({ progress }: { progress: DocNode['progress'] }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'h-1.5 w-1.5 shrink-0 rounded-full',
        progress === 'mastered' && 'bg-ok',
        progress === 'reading' && 'bg-warn',
        progress === 'unread' && 'bg-line-strong',
      )}
    />
  )
}

/* ---------------- 标签筛选结果 ---------------- */

function TaggedList({
  items,
  onOpen,
}: {
  items: ReturnType<typeof flattenDocs>
  onOpen: (sectionId: string, doc: DocNode) => void
}) {
  if (items.length === 0) {
    return (
      <p className="rounded-xl border border-line bg-surface px-4 py-10 text-center text-[13px] text-muted">
        这个标签下还没有文档
      </p>
    )
  }

  return (
    <div className="overflow-hidden rounded-xl border border-line bg-surface">
      {items.map(({ doc, section }) => (
        <button
          key={doc.id}
          type="button"
          onClick={() => onOpen(section.id, doc)}
          className="flex min-h-[52px] w-full items-center gap-3 border-b border-line px-3 py-2.5 text-left last:border-b-0 active:bg-surface-2"
        >
          <ProgressDot progress={doc.progress} />
          <span className="min-w-0 flex-1 truncate text-[15px] text-ink">{doc.title}</span>
          <span className="shrink-0 text-[11px] text-muted">{relativeTime(doc.updatedAt)}</span>
        </button>
      ))}
    </div>
  )
}

function EmptyState({ onNewDoc, onNewFolder }: { onNewDoc: () => void; onNewFolder: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-line-strong px-6 py-14 text-center">
      <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-surface-2 text-muted">
        <Icon name="file" className="h-5 w-5" />
      </div>
      <p className="text-sm text-ink">这里还是空的</p>
      <p className="mt-1 mb-4 text-[13px] text-muted">先建一个目录分组，或者直接写第一篇文档。</p>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={onNewFolder}
          className="h-10 rounded-lg border border-line bg-surface-2 px-4 text-sm text-ink-2 active:bg-surface-3"
        >
          新建目录
        </button>
        <button
          type="button"
          onClick={onNewDoc}
          className="h-10 rounded-lg bg-accent px-4 text-sm font-medium text-[color:var(--hl-canvas)] active:brightness-95"
        >
          新建文档
        </button>
      </div>
    </div>
  )
}
