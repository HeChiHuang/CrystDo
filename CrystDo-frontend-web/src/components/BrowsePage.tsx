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
      <div className="flex h-full flex-col items-center justify-center gap-3 text-sm text-muted">
        <p>这个分区不存在，可能已经被删掉了。</p>
        <Link to="/" className="text-accent hover:underline">
          回到首页
        </Link>
      </div>
    )
  }

  if (!folders) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 text-sm text-muted">
        <p>这个目录不存在。</p>
        <Link to={`/s/${section.id}`} className="text-accent hover:underline">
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
      description: '建好之后点「编辑」就能写 Markdown。',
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

  const handleRename = async (node: TreeNode) => {    const title = await dialog.prompt({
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
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[1180px] px-6 py-6">
        {/* 面包屑 */}
        <nav aria-label="位置" className="mb-3 flex flex-wrap items-center gap-1 text-[13px] text-muted">
          <Link to={`/s/${section.id}`} className="inline-flex items-center gap-1 hover:text-ink">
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
                  className="hover:text-ink"
                >
                  {folder.title}
                </Link>
              )}
            </span>
          ))}
        </nav>

        {/* 标题 + 操作 */}
        <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            <h1 className="truncate text-[22px] font-semibold tracking-tight text-ink">{currentTitle}</h1>
            <p className="mt-1 text-[13px] text-muted">
              {children.length} 个条目 · {totalDocs} 篇文档
              {activeTag && ` · 已筛选标签「${activeTag}」`}
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface-2 px-3 py-1.5 text-sm text-ink-2 transition-colors hover:border-line-strong hover:text-ink"
            >
              <Icon name="upload" className="h-4 w-4" />
              导入 .md
            </button>
            <button
              type="button"
              onClick={() => void handleNewFolder()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface-2 px-3 py-1.5 text-sm text-ink-2 transition-colors hover:border-line-strong hover:text-ink"
            >
              <Icon name="folder" className="h-4 w-4" />
              新建目录
            </button>
            <button
              type="button"
              onClick={() => void handleNewDoc()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-sm font-medium text-[color:var(--hl-canvas)] transition-[filter] hover:brightness-110"
            >
              <Icon name="plus" className="h-4 w-4" />
              新建文档
            </button>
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

        {/* 标签筛选 */}
        {tags.length > 0 && (
          <div className="mb-4 flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setActiveTag(null)}
              className={cn(
                'rounded-full border px-2.5 py-0.5 text-[12px] transition-colors',
                activeTag === null
                  ? 'border-accent/50 bg-accent-soft text-accent-ink'
                  : 'border-line text-muted hover:border-line-strong hover:text-ink-2',
              )}
            >
              全部
            </button>
            {tags.map((t) => (
              <button
                key={t.tag}
                type="button"
                onClick={() => setActiveTag((cur) => (cur === t.tag ? null : t.tag))}
                className={cn(
                  'rounded-full border px-2.5 py-0.5 text-[12px] transition-colors',
                  activeTag === t.tag
                    ? 'border-accent/50 bg-accent-soft text-accent-ink'
                    : 'border-line text-muted hover:border-line-strong hover:text-ink-2',
                )}
              >
                {t.tag}
                <span className="ml-1 opacity-55">{t.count}</span>
              </button>
            ))}
          </div>
        )}

        {/* 内容 */}
        {taggedDocs ? (
          <TaggedList
            items={taggedDocs}
            onOpen={(secId, doc) => navigate(`/s/${secId}/d/${doc.id}`)}
          />
        ) : children.length === 0 ? (
          <EmptyState onNewDoc={() => void handleNewDoc()} onNewFolder={() => void handleNewFolder()} />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {children.map((node, index) =>
              node.type === 'folder' ? (
                <FolderCard
                  key={node.id}
                  folder={node}
                  menu={menuFor(node, index)}
                  onOpen={() => openFolder(node)}
                />
              ) : (
                <DocCard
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

/* ---------------- 卡片 ---------------- */

function cardShell(extra: string) {
  return cn(
    'group relative flex cursor-pointer flex-col rounded-xl border border-line bg-surface p-4 transition-all',
    'hover:-translate-y-px hover:border-line-strong hover:bg-surface-2/70 hover:shadow-[var(--hl-shadow)]',
    extra,
  )
}

function CardMenu({ items }: { items: MenuItem[] }) {
  return (
    <div
      className="absolute top-2.5 right-2.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100"
      onClick={(e) => e.stopPropagation()}
    >
      <Dropdown items={items} />
    </div>
  )
}

function FolderCard({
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
      className={cardShell('min-h-[116px]')}
    >
      <CardMenu items={menu} />

      <div className="flex items-center gap-2.5 pr-8">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent-soft text-accent">
          <Icon name="folder" className="h-4 w-4" />
        </span>
        <span className="min-w-0 flex-1 truncate text-[15px] font-medium text-ink">{folder.title}</span>
      </div>

      <div className="mt-auto pt-3 text-[12px] text-muted">
        {folder.children.length} 个条目 · {docs} 篇文档
      </div>
    </div>
  )
}

function DocCard({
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
      className={cardShell('min-h-[132px]')}
    >
      <CardMenu items={menu} />

      <div className="flex items-center gap-2 pr-8">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-surface-3 text-ink-2">
          <Icon name="file" className="h-4 w-4" />
        </span>
        <span className="line-clamp-2 text-[14.5px] leading-snug font-medium text-ink">{doc.title}</span>
      </div>

      <p className="mt-2 line-clamp-2 text-[12px] leading-relaxed text-muted">
        {excerpt(content, 60) || '还没有内容'}
      </p>

      <div className="mt-auto flex items-center gap-2 pt-3">
        <ProgressDot progress={doc.progress} />
        <span className="text-[11px] text-muted">{meta.label}</span>
        <span className="ml-auto text-[11px] text-muted">{relativeTime(doc.updatedAt)}</span>
      </div>
    </div>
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
  return (
    <div className="overflow-hidden rounded-xl border border-line bg-surface">
      {items.map(({ doc, section, folders }) => (
        <button
          key={doc.id}
          type="button"
          onClick={() => onOpen(section.id, doc)}
          className="flex w-full items-center gap-3 border-b border-line px-4 py-3 text-left transition-colors last:border-b-0 hover:bg-surface-2"
        >
          <ProgressDot progress={doc.progress} />
          <span className="min-w-0 flex-1 truncate text-sm text-ink">{doc.title}</span>
          <span className="hidden shrink-0 text-[11px] text-muted sm:block">
            {[section.title, ...folders.map((f) => f.title)].join(' / ')}
          </span>
          <span className="shrink-0 text-[11px] text-muted">{relativeTime(doc.updatedAt)}</span>
        </button>
      ))}

      {items.length === 0 && (
        <p className="px-4 py-8 text-center text-sm text-muted">这个标签下还没有文档</p>
      )}
    </div>
  )
}

function EmptyState({ onNewDoc, onNewFolder }: { onNewDoc: () => void; onNewFolder: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-line-strong px-6 py-16 text-center">
      <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-surface-2 text-muted">
        <Icon name="file" className="h-5 w-5" />
      </div>
      <p className="text-sm text-ink">这里还是空的</p>
      <p className="mt-1 mb-4 text-[13px] text-muted">先建一个目录分组，或者直接写第一篇文档。</p>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={onNewFolder}
          className="rounded-lg border border-line bg-surface-2 px-3 py-1.5 text-sm text-ink-2 hover:border-line-strong hover:text-ink"
        >
          新建目录
        </button>
        <button
          type="button"
          onClick={onNewDoc}
          className="rounded-lg bg-accent px-3 py-1.5 text-sm font-medium text-[color:var(--hl-canvas)] hover:brightness-110"
        >
          新建文档
        </button>
      </div>
    </div>
  )
}
