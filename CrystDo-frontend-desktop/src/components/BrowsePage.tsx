import { useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useStore } from '../store/StoreContext'
import { useDialog } from './DialogProvider'
import { Dropdown, Icon } from './ui'
import { ImportDialog } from './ImportDialog'
import { setAskImportTarget, shouldAskImportTarget } from '../lib/prefs'
import type { MenuItem } from './ui'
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
  const [pendingImport, setPendingImport] = useState<File[] | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  const section = data.sections.find((s) => s.id === sectionId)
  const folders = useMemo(
    () => (section ? resolveFolders(section, folderIds) : null),
    [section, folderIds],
  )

  // collectTags 要遍历整个分区，flattenDocs 要把树拍平 —— 都别在每次渲染重算
  const tags = useMemo(() => (section ? collectTags(section).slice(0, 12) : []), [section])
  const taggedDocs = useMemo(() => {
    if (!activeTag || !section) return null
    return flattenDocs([section]).filter(({ doc }) => doc.tags.includes(activeTag))
  }, [activeTag, section])

  if (!section) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 text-[12px] text-dim">
        <p>这个分区不存在了</p>
        <Link to="/" className="text-accent-text hover:underline">
          回到首页
        </Link>
      </div>
    )
  }

  if (!folders) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 text-[12px] text-dim">
        <p>这个目录不存在了</p>
        <Link to={`/s/${section.id}`} className="text-accent-text hover:underline">
          回到「{section.title}」
        </Link>
      </div>
    )
  }

  const children = childrenOf(section, folders)
  const currentTitle = folders.length > 0 ? folders[folders.length - 1].title : section.title
  const totalDocs = children.reduce((sum, n) => sum + countDocs(n), 0)

  const openFolder = (folder: FolderNode) =>
    navigate(`/s/${section.id}/f/${[...folderIds, folder.id].join('/')}`)

  const handleNewFolder = async () => {
    const id = addFolder(section.id, folderIds)
    const title = await dialog.prompt({
      title: '新建目录',
      description: '目录可以无限嵌套，用来分组同类文档。',
      label: '目录名称',
      placeholder: '例如：动态规划 / 周报',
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
      description: '建好后点「编辑」就能写 Markdown。',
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

  /** 把 .md 文件导到指定目录：标题优先取文件里的一级标题 */
  const importFiles = async (files: File[], target: string[]) => {
    let count = 0
    for (const file of files) {
      const text = await file.text()
      if (!text.trim()) continue
      const id = addDoc(section.id, target)
      const heading = text.match(/^\s{0,3}#\s+(.+)$/m)?.[1]?.trim()
      const baseName = file.name.replace(/\.(md|markdown|txt)$/i, '')
      renameNode(section.id, id, heading || baseName || '未命名文档')
      setContent(id, text)
      count += 1
    }
    if (count > 0) setActiveTag(null)
  }

  const handleImportFiles = async (files: File[]) => {
    if (files.length === 0) return
    if (shouldAskImportTarget()) {
      setPendingImport(files)
      return
    }
    await importFiles(files, folderIds.length > 0 ? folderIds : [])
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
          ? `这个目录和它下面的 ${docs} 篇文档会一起删掉，不能撤销。`
          : '这篇文档会被删掉，不能撤销。',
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
    { label: '删除', icon: 'trash', danger: true, dividerBefore: true, onSelect: () => void handleDelete(node) },
  ]

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* 顶部：面包屑 + 操作 + 标题 */}
      <header className="shrink-0 border-b border-line">
        <div className="mx-auto w-full max-w-[920px] px-3 pt-2 pb-2">
          <div className="flex items-center gap-1">
            <nav aria-label="位置" className="flex min-w-0 flex-1 items-center gap-1 text-[11.5px] text-dim">
              {folders.length > 0 ? (
                <>
                  <Link to={`/s/${section.id}`} className="inline-flex shrink-0 items-center gap-1 hover:text-fg">
                    <span className="text-[11px]">{section.icon || '📁'}</span>
                    {section.title}
                  </Link>
                  {folders.map((folder, i) => (
                    <span key={folder.id} className="flex min-w-0 items-center gap-1">
                      <Icon name="chevronRight" className="h-2.5 w-2.5 shrink-0 opacity-40" />
                      {i === folders.length - 1 ? (
                        <span className="truncate text-fg2">{folder.title}</span>
                      ) : (
                        <Link
                          to={`/s/${section.id}/f/${folders
                            .slice(0, i + 1)
                            .map((f) => f.id)
                            .join('/')}`}
                          className="truncate hover:text-fg"
                        >
                          {folder.title}
                        </Link>
                      )}
                    </span>
                  ))}
                </>
              ) : (
                <span className="truncate">全部内容</span>
              )}
            </nav>

            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="inline-flex h-6 items-center gap-1 rounded-md px-1.5 text-[11.5px] text-dim transition-colors hover:bg-panel2 hover:text-fg"
              >
                <Icon name="upload" className="h-3.5 w-3.5" />
                导入 .md
              </button>
              <button
                type="button"
                onClick={() => void handleNewFolder()}
                className="inline-flex h-6 items-center gap-1 rounded-md px-1.5 text-[11.5px] text-dim transition-colors hover:bg-panel2 hover:text-fg"
              >
                <Icon name="folder" className="h-3.5 w-3.5" />
                新建目录
              </button>
              <button
                type="button"
                onClick={() => void handleNewDoc()}
                className="inline-flex h-6 items-center gap-1 rounded-md bg-accent px-2 text-[11.5px] font-medium text-white transition-[filter] hover:brightness-110"
              >
                <Icon name="plus" className="h-3.5 w-3.5" />
                新建文档
              </button>
            </div>
          </div>

          <div className="mt-1 flex items-baseline gap-2">
            <h1 className="truncate text-[15px] font-semibold tracking-tight text-fg">{currentTitle}</h1>
            <span className="shrink-0 text-[11px] text-dim">
              {children.length} 项 · {totalDocs} 篇
            </span>
          </div>
        </div>
      </header>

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

      {/* 列表 */}
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-[920px] px-2 py-1.5">
        {tags.length > 0 && (
          <div className="mb-1.5 flex flex-wrap items-center gap-1 px-1">
            <TagChip active={activeTag === null} onClick={() => setActiveTag(null)}>
              全部
            </TagChip>
            {tags.map((t) => (
              <TagChip
                key={t.tag}
                active={activeTag === t.tag}
                onClick={() => setActiveTag((cur) => (cur === t.tag ? null : t.tag))}
              >
                {t.tag}
                <span className="ml-1 opacity-50">{t.count}</span>
              </TagChip>
            ))}
          </div>
        )}

        {taggedDocs ? (
          <div>
            {taggedDocs.map(({ doc, section: sec, folders: trail }) => (
              <Row
                key={doc.id}
                icon="file"
                title={doc.title}
                subtitle={[sec.title, ...trail.map((f) => f.title)].join(' / ')}
                onClick={() => navigate(`/s/${sec.id}/d/${doc.id}`)}
                trailing={
                  <>
                    <ProgressLabel doc={doc} />
                    <span className="w-[52px] text-right text-[10.5px] text-dim">
                      {relativeTime(doc.updatedAt)}
                    </span>
                  </>
                }
              />
            ))}
            {taggedDocs.length === 0 && (
              <p className="px-3 py-6 text-center text-[12px] text-dim">这个标签下还没有文档</p>
            )}
          </div>
        ) : children.length === 0 ? (
          <EmptyState onNewDoc={() => void handleNewDoc()} onNewFolder={() => void handleNewFolder()} />
        ) : (
          <div>
            {children.map((node, index) =>
              node.type === 'folder' ? (
                <FolderRow
                  key={node.id}
                  folder={node}
                  menu={menuFor(node, index)}
                  onDelete={() => void handleDelete(node)}
                  onOpen={() => openFolder(node)}
                />
              ) : (
                <DocRow
                  key={node.id}
                  doc={node}
                  content={data.contents[node.id] ?? ''}
                  menu={menuFor(node, index)}
                  onDelete={() => void handleDelete(node)}
                  onOpen={() => navigate(`/s/${section.id}/d/${node.id}`)}
                />
              ),
            )}
          </div>
        )}
        </div>
      </div>

      {pendingImport ? (
        <ImportDialog
          count={pendingImport.length}
          canUseCurrent={folderIds.length > 0}
          onCancel={() => setPendingImport(null)}
          onConfirm={(mode, remember) => {
            if (remember) setAskImportTarget(false)
            const target = mode === 'current' ? folderIds : []
            const files = pendingImport
            setPendingImport(null)
            void importFiles(files, target)
          }}
        />
      ) : null}
    </div>
  )
}

/* ---------------- 行 ---------------- */

/** 鼠标移到文档上就开始下载文档页 + 渲染器，点进去时基本已就绪（bundle-preload） */
function preloadDocPage() {
  void import('./DocPage')
  void import('./MarkdownBody')
}

function Row({
  icon,
  title,
  subtitle,
  onClick,
  onPreload,
  trailing,
  leading,
  menu,
  onDelete,
}: {
  icon: 'file' | 'folder'
  title: string
  subtitle?: string
  onClick: () => void
  onPreload?: () => void
  trailing?: React.ReactNode
  leading?: React.ReactNode
  menu?: MenuItem[]
  onDelete?: () => void
}) {
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onClick}
      onMouseEnter={onPreload}
      onKeyDown={(e) => {
        if (e.key === 'Enter') onClick()
      }}
      className="hl-row group flex h-[32px] items-center gap-2 rounded-md px-2 transition-colors hover:bg-panel2"
    >
      {leading ?? <Icon name={icon} className="h-3.5 w-3.5 shrink-0 text-dim" />}

      <span className="min-w-0 flex-1 truncate text-[12.5px] text-fg2 group-hover:text-fg">{title}</span>

      {subtitle && <span className="hidden max-w-[200px] shrink-0 truncate text-[10.5px] text-dim md:block">{subtitle}</span>}

      {trailing}

      {onDelete && (
        <button
          type="button"
          title="删除"
          aria-label={`删除 ${title}`}
          onClick={(e) => {
            e.stopPropagation()
            onDelete()
          }}
          className="shrink-0 rounded p-1 text-dim opacity-0 transition-opacity hover:bg-danger-soft hover:text-danger group-hover:opacity-100"
        >
          <Icon name="trash" className="h-3 w-3" />
        </button>
      )}

      {menu && (
        <div className="shrink-0 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
          <Dropdown items={menu} triggerLabel={`${title} 的操作`} />
        </div>
      )}
    </div>
  )
}

function FolderRow({
  folder,
  menu,
  onDelete,
  onOpen,
}: {
  folder: FolderNode
  menu: MenuItem[]
  onDelete: () => void
  onOpen: () => void
}) {
  const docs = countDocs(folder)
  return (
    <Row
      icon="folder"
      title={folder.title}
      onClick={onOpen}
      leading={<Icon name="folder" className="h-3.5 w-3.5 shrink-0 text-accent-text/70" />}
      trailing={
        <span className="w-[52px] text-right text-[10.5px] text-dim">{docs} 篇</span>
      }
      menu={menu}
      onDelete={onDelete}
    />
  )
}

function DocRow({
  doc,
  content,
  menu,
  onDelete,
  onOpen,
}: {
  doc: DocNode
  content: string
  menu: MenuItem[]
  onDelete: () => void
  onOpen: () => void
}) {
  return (
    <Row
      icon="file"
      title={doc.title}
      subtitle={excerpt(content, 40)}
      onClick={onOpen}
      onPreload={preloadDocPage}
      trailing={
        <>
          {doc.tags.slice(0, 2).map((tag) => (
            <span key={tag} className="hidden shrink-0 text-[10.5px] text-dim lg:block">
              {tag}
            </span>
          ))}
          <ProgressLabel doc={doc} />
          <span className="w-[52px] text-right text-[10.5px] text-dim">{relativeTime(doc.updatedAt)}</span>
        </>
      }
      menu={menu}
      onDelete={onDelete}
    />
  )
}

function ProgressLabel({ doc }: { doc: DocNode }) {
  const map = {
    unread: { dot: 'bg-line2', text: '未读' },
    reading: { dot: 'bg-warn', text: '在读' },
    mastered: { dot: 'bg-ok', text: '掌握' },
  } as const
  const m = map[doc.progress]
  return (
    <span className="flex w-[44px] shrink-0 items-center gap-1.5">
      <span className={cn('h-1.5 w-1.5 rounded-full', m.dot)} />
      <span className="text-[10.5px] text-dim">{m.text}</span>
    </span>
  )
}

function TagChip({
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
        'inline-flex h-[19px] items-center rounded px-1.5 text-[10.5px] transition-colors',
        active ? 'bg-accent-soft text-accent-text' : 'text-dim hover:bg-panel2 hover:text-fg2',
      )}
    >
      {children}
    </button>
  )
}

function EmptyState({ onNewDoc, onNewFolder }: { onNewDoc: () => void; onNewFolder: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
      <Icon name="file" className="mb-2 h-6 w-6 text-line2" />
      <p className="text-[12.5px] text-fg2">这里还是空的</p>
      <p className="mt-0.5 mb-3 text-[11.5px] text-dim">建个目录分组，或者直接导入一个 .md 文件。</p>
      <div className="flex gap-1.5">
        <button
          type="button"
          onClick={onNewFolder}
          className="h-6 rounded-md border border-line px-2 text-[11.5px] text-fg2 hover:border-line2 hover:text-fg"
        >
          新建目录
        </button>
        <button
          type="button"
          onClick={onNewDoc}
          className="h-6 rounded-md bg-accent px-2 text-[11.5px] font-medium text-white hover:brightness-110"
        >
          新建文档
        </button>
      </div>
    </div>
  )
}
