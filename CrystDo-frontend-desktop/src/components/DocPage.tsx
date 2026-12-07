import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useStore } from '../store/StoreContext'
import { useDialog } from './DialogProvider'
import { Dropdown, Icon } from './ui'
import { MarkdownView } from './MarkdownView'
import DiagramPanel from './DiagramPanel'
import { InterviewSetup } from './InterviewSetup'
import { Outline } from './Outline'
import { PROGRESS_META } from '../types'
import type { DocNode, FolderNode, Progress } from '../types'
import { isFolder, locate } from '../lib/tree'
import { extractHeadings, stripLeadingTitle } from '../lib/md'
import { countWords, readingMinutes, relativeTime } from '../lib/format'
import { cn } from '../lib/cn'

const PROGRESS_ORDER: Progress[] = ['unread', 'reading', 'mastered']

/**
 * 路由层：只负责「找到这篇文档」，然后就交给 DocView。
 *
 * 这样 DocView 可以用 `key={doc.id}` 挂载 —— 换文档时组件整个重建，
 * 编辑器状态自然重置，不需要在 effect 里 setState（rerender-derived-state-no-effect）。
 */
export default function DocPage() {
  const params = useParams()
  const sectionId = params.sectionId ?? ''
  const docId = params.docId ?? ''
  const { data } = useStore()

  const section = data.sections.find((s) => s.id === sectionId)
  // 这个查找是 O(n) 的树遍历，滚动时不能每帧重跑
  const located = useMemo(() => (section ? locate(section, docId) : null), [section, docId])
  const doc = located && !isFolder(located.node) ? located.node : null

  if (!section) {
    return <Notice text="这个分区不存在了" backTo="/" backText="回到首页" />
  }

  if (!doc || !located) {
    return (
      <Notice text="这篇文档不存在了" backTo={`/s/${section.id}`} backText={`回到「${section.title}」`} />
    )
  }

  return (
    <DocView
      key={doc.id}
      sectionId={section.id}
      sectionTitle={section.title}
      sectionIcon={section.icon}
      doc={doc}
      trail={located.ancestors}
      content={data.contents[doc.id] ?? ''}
    />
  )
}

function Notice({ text, backTo, backText }: { text: string; backTo: string; backText: string }) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-2 text-[12px] text-dim">
      <p>{text}</p>
      <Link to={backTo} className="text-accent-text hover:underline">
        {backText}
      </Link>
    </div>
  )
}

function DocView({
  sectionId,
  sectionTitle,
  sectionIcon,
  doc,
  trail,
  content,
}: {
  sectionId: string
  sectionTitle: string
  sectionIcon: string
  doc: DocNode
  trail: FolderNode[]
  content: string
}) {
  const { setContent, setProgress, setTags, renameNode, deleteNode } = useStore()
  const dialog = useDialog()
  const navigate = useNavigate()

  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(content)
  const [activeId, setActiveId] = useState('')
  const [diagramOpen, setDiagramOpen] = useState(false)
  const [interviewOpen, setInterviewOpen] = useState(false)
  const scrollRef = useRef<HTMLDivElement>(null)

  const rendered = useMemo(() => stripLeadingTitle(content, doc.title), [content, doc.title])
  const previewSource = useMemo(() => stripLeadingTitle(draft, doc.title), [draft, doc.title])
  const headings = useMemo(
    () => extractHeadings(editing ? previewSource : rendered),
    [editing, previewSource, rendered],
  )
  const words = useMemo(() => countWords(content), [content])

  // 订阅滚动来高亮大纲（这是真的外部事件，不是派生状态，所以放 effect 是对的）
  useEffect(() => {
    if (editing) return
    const root = scrollRef.current
    if (!root) return

    const update = () => {
      const els = Array.from(root.querySelectorAll<HTMLElement>('.md h1, .md h2, .md h3, .md h4')).filter(
        (el) => el.id,
      )
      if (els.length === 0) {
        setActiveId('')
        return
      }
      const line = root.getBoundingClientRect().top + 40
      let current = els[0].id
      for (const el of els) {
        if (el.getBoundingClientRect().top <= line) current = el.id
        else break
      }
      // 同一个值 React 会自己跳过重渲染，这里不用再判一次
      setActiveId(current)
    }

    update()
    root.addEventListener('scroll', update, { passive: true })
    return () => root.removeEventListener('scroll', update)
  }, [editing, content, headings.length])

  const startEdit = () => {
    setDraft(content)
    setEditing(true)
  }

  const openDiagram = () => {
    setDiagramOpen(true)
  }

  const save = () => {
    setContent(doc.id, draft)
    setEditing(false)
  }

  const handleRename = async () => {
    const title = await dialog.prompt({
      title: '重命名文档',
      label: '标题',
      initial: doc.title,
      confirmText: '保存',
    })
    if (title) renameNode(sectionId, doc.id, title)
  }

  const handleDelete = async () => {
    const ok = await dialog.confirm({
      title: `删除「${doc.title}」？`,
      description: '删除后不能撤销。',
      confirmText: '删除',
      danger: true,
    })
    if (!ok) return
    deleteNode(sectionId, doc.id)
    navigate(trail.length > 0 ? `/s/${sectionId}/f/${trail.map((f) => f.id).join('/')}` : `/s/${sectionId}`)
  }

  const addTag = async () => {
    const tag = await dialog.prompt({
      title: '添加标签',
      description: '标签会在列表页汇总成筛选条。',
      label: '标签名',
      placeholder: '例如：复盘',
      confirmText: '添加',
    })
    if (tag && !doc.tags.includes(tag)) setTags(sectionId, doc.id, [...doc.tags, tag])
  }

  const removeTag = (tag: string) => setTags(sectionId, doc.id, doc.tags.filter((t) => t !== tag))

  const jumpTo = (id: string) => {
    scrollRef.current?.querySelector<HTMLElement>(`#${CSS.escape(id)}`)?.scrollIntoView({
      behavior: 'smooth',
      block: 'start',
    })
  }

  /* ---------------- 编辑模式 ---------------- */
  if (editing) {
    return (
      <div className="flex h-full flex-col">
        <div className="flex h-9 shrink-0 items-center gap-2 border-b border-line px-3">
          <span className="truncate text-[12px] text-fg">编辑：{doc.title}</span>
          <span className="text-[10.5px] text-dim">Markdown · Ctrl S 保存</span>
          <div className="ml-auto flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="h-6 rounded-md px-2 text-[11.5px] text-dim transition-colors hover:bg-panel2 hover:text-fg"
            >
              取消
            </button>
            <button
              type="button"
              onClick={save}
              className="inline-flex h-6 items-center gap-1 rounded-md bg-accent px-2 text-[11.5px] font-medium text-white hover:brightness-110"
            >
              <Icon name="check" className="h-3 w-3" />
              保存
            </button>
          </div>
        </div>

        <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-2">
          <textarea
            autoFocus
            value={draft}
            spellCheck={false}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
                e.preventDefault()
                save()
              }
            }}
            className="h-full w-full resize-none border-r border-line bg-bg p-4 font-mono text-[12.5px] leading-[1.7] text-fg outline-none"
          />
          <div className="min-h-0 overflow-y-auto bg-panel p-4">
            <p className="mb-3 text-[10px] font-medium tracking-[0.1em] text-dim uppercase">预览</p>
            <MarkdownView source={previewSource} />
          </div>
        </div>
      </div>
    )
  }

  /* ---------------- 阅读模式 ---------------- */
  return (
    <>
      <div className="flex h-full min-h-0">
      <div ref={scrollRef} className="min-w-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-[740px] px-6 py-4">
          <nav aria-label="位置" className="mb-2 flex flex-wrap items-center gap-1 text-[11px] text-dim">
            <Link to={`/s/${sectionId}`} className="inline-flex items-center gap-1 hover:text-fg">
              <span>{sectionIcon || '📁'}</span>
              {sectionTitle}
            </Link>
            {trail.map((folder, i) => (
              <span key={folder.id} className="flex items-center gap-1">
                <Icon name="chevronRight" className="h-2.5 w-2.5 opacity-40" />
                <Link
                  to={`/s/${sectionId}/f/${trail
                    .slice(0, i + 1)
                    .map((f) => f.id)
                    .join('/')}`}
                  className="hover:text-fg"
                >
                  {folder.title}
                </Link>
              </span>
            ))}
          </nav>

          <header className="mb-4">
            <div className="flex items-start justify-between gap-3">
              <h1 className="min-w-0 text-[20px] leading-snug font-semibold tracking-tight text-fg">
                {doc.title}
              </h1>
              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={() => void openDiagram()}
                  title="查看架构图"
                  className="inline-flex h-6 items-center gap-1 rounded-md border border-line px-1.5 text-[11.5px] text-fg2 transition-colors hover:border-line2 hover:text-fg"
                >
                  <Icon name="graph" className="h-3 w-3" />
                  架构图
                </button>
                <button
                  type="button"
                  onClick={() => setInterviewOpen(true)}
                  title="模拟面试"
                  className="inline-flex h-6 items-center gap-1 rounded-md border border-line px-1.5 text-[11.5px] text-fg2 transition-colors hover:border-line2 hover:text-fg"
                >
                  <Icon name="book" className="h-3 w-3" />
                  模拟面试
                </button>
                <button
                  type="button"
                  onClick={startEdit}
                  className="inline-flex h-6 items-center gap-1 rounded-md border border-line px-1.5 text-[11.5px] text-fg2 transition-colors hover:border-line2 hover:text-fg"
                >
                  <Icon name="edit" className="h-3 w-3" />
                  编辑
                </button>
                <button
                  type="button"
                  onClick={() => void handleDelete()}
                  title="删除文档"
                  aria-label="删除文档"
                  className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-line text-fg2 transition-colors hover:border-danger/60 hover:text-danger"
                >
                  <Icon name="trash" className="h-3 w-3" />
                </button>
                <Dropdown
                  triggerLabel="文档操作"
                  items={[
                    { label: '重命名', icon: 'edit', onSelect: () => void handleRename() },
                    {
                      label: '删除文档',
                      icon: 'trash',
                      danger: true,
                      dividerBefore: true,
                      onSelect: () => void handleDelete(),
                    },
                  ]}
                />
              </div>
            </div>

            <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-[10.5px] text-dim">
              <span className="inline-flex items-center gap-1">
                <Icon name="clock" className="h-3 w-3" />
                {relativeTime(doc.updatedAt)}
              </span>
              <span>{words} 字</span>
              <span>约 {readingMinutes(content)} 分钟</span>

              <div className="inline-flex items-center gap-0.5 rounded border border-line p-px">
                {PROGRESS_ORDER.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setProgress(sectionId, doc.id, p)}
                    className={cn(
                      'rounded px-1.5 py-px text-[10px] transition-colors',
                      doc.progress === p
                        ? p === 'mastered'
                          ? 'bg-ok/15 text-ok'
                          : p === 'reading'
                            ? 'bg-warn/15 text-warn'
                            : 'bg-panel3 text-fg'
                        : 'text-dim hover:text-fg2',
                    )}
                  >
                    {PROGRESS_META[p].label}
                  </button>
                ))}
              </div>

              <span className="flex items-center gap-1">
                {doc.tags.map((tag) => (
                  <span
                    key={tag}
                    className="group/tag inline-flex items-center gap-1 rounded bg-panel2 px-1.5 py-px text-[10px] text-fg2"
                  >
                    {tag}
                    <button
                      type="button"
                      aria-label={`移除标签 ${tag}`}
                      onClick={() => removeTag(tag)}
                      className="text-dim opacity-0 transition-opacity group-hover/tag:opacity-100 hover:text-danger"
                    >
                      <Icon name="x" className="h-2 w-2" />
                    </button>
                  </span>
                ))}
                <button
                  type="button"
                  onClick={() => void addTag()}
                  className="inline-flex items-center gap-0.5 rounded px-1 py-px text-[10px] text-dim transition-colors hover:bg-panel2 hover:text-fg2"
                >
                  <Icon name="plus" className="h-2.5 w-2.5" />
                  标签
                </button>
              </span>
            </div>
          </header>

          {rendered.trim() ? (
            <div className="selectable">
              <MarkdownView source={rendered} />
            </div>
          ) : (
            <div className="rounded-lg border border-dashed border-line py-12 text-center">
              <p className="text-[12px] text-fg2">这篇文档还是空的</p>
              <button
                type="button"
                onClick={startEdit}
                className="mt-2 h-6 rounded-md bg-accent px-2 text-[11.5px] font-medium text-white hover:brightness-110"
              >
                开始写
              </button>
            </div>
          )}
        </div>
      </div>

      <aside className="hidden w-[190px] shrink-0 overflow-y-auto border-l border-line px-3 py-4 xl:block">
        <p className="mb-1.5 text-[10px] font-semibold tracking-[0.1em] text-dim uppercase">大纲</p>
        <Outline headings={headings} activeId={activeId} onJump={jumpTo} />
      </aside>
      </div>

      {diagramOpen ? (
        <DiagramPanel
          docId={doc.id}
          docTitle={doc.title}
          docContent={content}
          onClose={() => setDiagramOpen(false)}
        />
      ) : null}

      {interviewOpen ? (
        <InterviewSetup presetDocIds={[doc.id]} onClose={() => setInterviewOpen(false)} />
      ) : null}
    </>
  )
}
