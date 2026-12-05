import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useStore } from '../store/StoreContext'
import { useDialog } from './DialogProvider'
import { Dropdown, Icon } from './ui'
import { MarkdownBody } from './MarkdownBody'
import { Outline } from './Outline'
import { PROGRESS_META } from '../types'
import type { Progress } from '../types'
import { isFolder, locate } from '../lib/tree'
import { extractHeadings, stripLeadingTitle } from '../lib/md'
import { countWords, readingMinutes, relativeTime } from '../lib/format'
import { cn } from '../lib/cn'

const PROGRESS_ORDER: Progress[] = ['unread', 'reading', 'mastered']

export function DocPage() {
  const params = useParams()
  const sectionId = params.sectionId ?? ''
  const docId = params.docId ?? ''

  const { data, setContent, setProgress, setTags, renameNode, deleteNode } = useStore()
  const dialog = useDialog()
  const navigate = useNavigate()

  const section = data.sections.find((s) => s.id === sectionId)
  const located = section ? locate(section, docId) : null
  const doc = located && !isFolder(located.node) ? located.node : null

  const content = data.contents[docId] ?? ''
  const docTitle = doc?.title ?? ''

  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(content)
  const [activeId, setActiveId] = useState('')
  const scrollRef = useRef<HTMLDivElement>(null)

  // 切换文档时重置编辑器状态
  useEffect(() => {
    setEditing(false)
    setDraft(content)
    setActiveId('')
    scrollRef.current?.scrollTo({ top: 0 })
  }, [docId, content])

  /** 去掉正文里与页面标题重复的那个 # 一级标题 */
  const rendered = useMemo(() => stripLeadingTitle(content, docTitle), [content, docTitle])
  const previewSource = useMemo(() => stripLeadingTitle(draft, docTitle), [draft, docTitle])

  const headings = useMemo(
    () => extractHeadings(editing ? previewSource : rendered),
    [editing, previewSource, rendered],
  )
  const words = useMemo(() => countWords(content), [content])

  // 滚动时高亮当前所在标题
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
      const line = root.getBoundingClientRect().top + 96
      let current = els[0].id
      for (const el of els) {
        if (el.getBoundingClientRect().top <= line) current = el.id
        else break
      }
      setActiveId(current)
    }

    update()
    root.addEventListener('scroll', update, { passive: true })
    return () => root.removeEventListener('scroll', update)
  }, [editing, content, headings.length])

  if (!section) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 text-sm text-muted">
        <p>这个分区不存在。</p>
        <Link to="/" className="text-accent hover:underline">
          回到首页
        </Link>
      </div>
    )
  }

  if (!doc || !located) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 text-sm text-muted">
        <p>这篇文档不存在，可能已经被删掉了。</p>
        <Link to={`/s/${section.id}`} className="text-accent hover:underline">
          回到「{section.title}」
        </Link>
      </div>
    )
  }

  const folderTrail = located.ancestors

  const startEdit = () => {
    setDraft(content)
    setEditing(true)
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
    if (title) renameNode(section.id, doc.id, title)
  }

  const handleDelete = async () => {
    const ok = await dialog.confirm({
      title: `删除「${doc.title}」？`,
      description: '删除后不能撤销，建议先确认里面有价值的内容已经备份。',
      confirmText: '删除',
      danger: true,
    })
    if (!ok) return
    deleteNode(section.id, doc.id)
    navigate(folderTrail.length > 0 ? `/s/${section.id}/f/${folderTrail.map((f) => f.id).join('/')}` : `/s/${section.id}`)
  }

  const addTag = async () => {
    const tag = await dialog.prompt({
      title: '添加标签',
      description: '标签用来在列表页筛选，同一分区里的标签会汇总成筛选条。',
      label: '标签名',
      placeholder: '例如：复盘',
      confirmText: '添加',
    })
    if (tag && !doc.tags.includes(tag)) setTags(section.id, doc.id, [...doc.tags, tag])
  }

  const removeTag = (tag: string) => setTags(section.id, doc.id, doc.tags.filter((t) => t !== tag))

  const jumpTo = (id: string) => {
    const el = scrollRef.current?.querySelector<HTMLElement>(`#${CSS.escape(id)}`)
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  /* ---------------- 编辑模式：左右分栏 ---------------- */
  if (editing) {
    return (
      <div className="flex h-full flex-col">
        <div className="flex h-12 shrink-0 items-center gap-2 border-b border-line bg-surface px-4">
          <span className="truncate text-sm text-ink">编辑：{doc.title}</span>
          <span className="text-[11px] text-muted">Markdown · Ctrl/⌘ + S 保存</span>
          <div className="ml-auto flex items-center gap-2">
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="rounded-lg px-3 py-1.5 text-sm text-muted transition-colors hover:bg-surface-2 hover:text-ink"
            >
              取消
            </button>
            <button
              type="button"
              onClick={save}
              className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-sm font-medium text-[color:var(--hl-canvas)] hover:brightness-110"
            >
              <Icon name="check" className="h-4 w-4" />
              保存
            </button>
          </div>
        </div>

        <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-2">
          <div className="min-h-0 overflow-hidden border-b border-line lg:border-r lg:border-b-0">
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
              className="h-full w-full resize-none bg-surface-2 p-5 font-mono text-[13px] leading-relaxed text-ink outline-none"
            />
          </div>

          <div className="min-h-0 overflow-y-auto bg-canvas p-5">
            <div className="mx-auto max-w-[760px]">
              <p className="mb-4 text-[11px] tracking-wide text-muted uppercase">实时预览</p>
              <MarkdownBody source={previewSource} />
            </div>
          </div>
        </div>
      </div>
    )
  }

  /* ---------------- 阅读模式 ---------------- */
  return (
    <div className="flex h-full min-h-0">
      <div ref={scrollRef} className="min-w-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-[820px] px-7 py-7">
          {/* 面包屑 */}
          <nav aria-label="位置" className="mb-4 flex flex-wrap items-center gap-1 text-[13px] text-muted">
            <Link to={`/s/${section.id}`} className="inline-flex items-center gap-1 hover:text-ink">
              <span>{section.icon || '📁'}</span>
              {section.title}
            </Link>
            {folderTrail.map((folder, i) => (
              <span key={folder.id} className="flex items-center gap-1">
                <Icon name="chevronRight" className="h-3 w-3 opacity-50" />
                <Link
                  to={`/s/${section.id}/f/${folderTrail
                    .slice(0, i + 1)
                    .map((f) => f.id)
                    .join('/')}`}
                  className="hover:text-ink"
                >
                  {folder.title}
                </Link>
              </span>
            ))}
          </nav>

          {/* 标题区 */}
          <header className="mb-6 border-b border-line pb-5">
            <div className="flex items-start justify-between gap-3">
              <h1 className="min-w-0 text-[26px] leading-tight font-semibold tracking-tight text-ink">
                {doc.title}
              </h1>

              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={startEdit}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface-2 px-3 py-1.5 text-sm text-ink-2 transition-colors hover:border-line-strong hover:text-ink"
                >
                  <Icon name="edit" className="h-3.5 w-3.5" />
                  编辑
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

            <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-[12px] text-muted">
              <span className="inline-flex items-center gap-1">
                <Icon name="clock" className="h-3.5 w-3.5" />
                {relativeTime(doc.updatedAt)}更新
              </span>
              <span>{words} 字</span>
              <span>约 {readingMinutes(content)} 分钟</span>

              {/* 阅读进度 */}
              <div className="ml-1 inline-flex overflow-hidden rounded-lg border border-line">
                {PROGRESS_ORDER.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setProgress(section.id, doc.id, p)}
                    className={cn(
                      'px-2 py-0.5 text-[11px] transition-colors',
                      doc.progress === p
                        ? p === 'mastered'
                          ? 'bg-accent-soft text-ok'
                          : p === 'reading'
                            ? 'bg-accent-soft text-warn'
                            : 'bg-surface-3 text-ink'
                        : 'text-muted hover:bg-surface-2 hover:text-ink-2',
                    )}
                  >
                    {PROGRESS_META[p].label}
                  </button>
                ))}
              </div>
            </div>

            {/* 标签 */}
            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              {doc.tags.length === 0 && <span className="text-[12px] text-muted">没有标签</span>}
              {doc.tags.map((tag) => (
                <span
                  key={tag}
                  className="group/tag inline-flex items-center gap-1 rounded-full border border-line bg-surface-2 py-0.5 pr-1 pl-2 text-[11.5px] text-ink-2"
                >
                  {tag}
                  <button
                    type="button"
                    aria-label={`移除标签 ${tag}`}
                    onClick={() => removeTag(tag)}
                    className="rounded-full p-0.5 text-muted opacity-0 transition-opacity hover:bg-surface-3 hover:text-danger group-hover/tag:opacity-100"
                  >
                    <Icon name="x" className="h-2.5 w-2.5" />
                  </button>
                </span>
              ))}
              <button
                type="button"
                onClick={() => void addTag()}
                className="inline-flex items-center gap-1 rounded-full border border-dashed border-line-strong px-2 py-0.5 text-[11.5px] text-muted transition-colors hover:border-accent hover:text-accent"
              >
                <Icon name="plus" className="h-2.5 w-2.5" />
                标签
              </button>
            </div>
          </header>

          {rendered.trim() ? (
            <MarkdownBody source={rendered} />
          ) : (
            <div className="rounded-xl border border-dashed border-line-strong px-6 py-14 text-center">
              <p className="text-sm text-ink">这篇文档还是空的</p>
              <button
                type="button"
                onClick={startEdit}
                className="mt-3 rounded-lg bg-accent px-3 py-1.5 text-sm font-medium text-[color:var(--hl-canvas)] hover:brightness-110"
              >
                开始写
              </button>
            </div>
          )}
        </div>
      </div>

      {/* 右侧大纲 */}
      <aside className="hidden w-[228px] shrink-0 overflow-y-auto border-l border-line px-4 py-7 xl:block">
        <div className="sticky top-0">
          <p className="mb-2.5 text-[11px] font-medium tracking-[0.12em] text-muted uppercase">大纲</p>
          <Outline headings={headings} activeId={activeId} onJump={jumpTo} />
        </div>
      </aside>
    </div>
  )
}
