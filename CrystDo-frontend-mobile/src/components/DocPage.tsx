import { useEffect, useMemo, useState } from 'react'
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
  const [showPreview, setShowPreview] = useState(false)
  const [draft, setDraft] = useState(content)
  const [activeId, setActiveId] = useState('')
  const [outlineOpen, setOutlineOpen] = useState(false)

  // 换文档：退出编辑、丢弃草稿、回到顶部
  useEffect(() => {
    setEditing(false)
    setShowPreview(false)
    setDraft(content)
    setActiveId('')
    setOutlineOpen(false)
    window.scrollTo({ top: 0 })
    // content 故意不进依赖：编辑保存后不要把正在写的草稿覆盖掉
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docId])

  /** 去掉正文里与页面标题重复的那个 # 一级标题 */
  const rendered = useMemo(() => stripLeadingTitle(content, docTitle), [content, docTitle])
  const previewSource = useMemo(() => stripLeadingTitle(draft, docTitle), [draft, docTitle])

  const headings = useMemo(
    () => extractHeadings(editing ? previewSource : rendered),
    [editing, previewSource, rendered],
  )
  const words = useMemo(() => countWords(content), [content])

  // 整页滚动时就监听 window，不再有内层滚动容器（iOS 上这种滚动手感才对）
  useEffect(() => {
    if (editing) return

    const update = () => {
      const els = Array.from(
        document.querySelectorAll<HTMLElement>('.md h1, .md h2, .md h3, .md h4'),
      ).filter((el) => el.id)
      if (els.length === 0) {
        setActiveId('')
        return
      }
      const line = 80
      let current = els[0].id
      for (const el of els) {
        if (el.getBoundingClientRect().top <= line) current = el.id
        else break
      }
      setActiveId(current)
    }

    update()
    window.addEventListener('scroll', update, { passive: true })
    return () => window.removeEventListener('scroll', update)
  }, [editing, rendered, headings.length])

  if (!section) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 px-8 pt-32 text-center text-[13px] text-muted">
        <p>这个分区不存在。</p>
        <Link to="/" className="text-accent">
          回到首页
        </Link>
      </div>
    )
  }

  if (!doc || !located) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 px-8 pt-32 text-center text-[13px] text-muted">
        <p>这篇文档不存在，可能已经被删掉了。</p>
        <Link to={`/s/${section.id}`} className="text-accent">
          回到「{section.title}」
        </Link>
      </div>
    )
  }

  const folderTrail = located.ancestors
  const folderPath = folderTrail.map((f) => f.id).join('/')

  const goBack = () => {
    const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0
    if (idx > 0) navigate(-1)
    else navigate(`/s/${section.id}`)
  }

  const startEdit = () => {
    setDraft(content)
    setEditing(true)
  }

  const save = () => {
    setContent(doc.id, draft)
    setEditing(false)
  }

  const cancelEdit = async () => {
    if (draft !== content) {
      const ok = await dialog.confirm({
        title: '放弃这次修改？',
        description: '没有保存的内容会丢掉。',
        confirmText: '放弃',
        danger: true,
      })
      if (!ok) return
      setDraft(content)
    }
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
    navigate(folderTrail.length > 0 ? `/s/${section.id}/f/${folderPath}` : `/s/${section.id}`)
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
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  /* ---------------- 编辑模式 ---------------- */
  if (editing) {
    return (
      <div className="flex min-h-[calc(100dvh-3.5rem)] flex-col">
        <header className="pt-safe sticky top-0 z-30 border-b border-line bg-surface/95 backdrop-blur-md">
          <div className="flex h-14 items-center gap-1 px-2">
            <button
              type="button"
              onClick={() => void cancelEdit()}
              className="flex h-10 items-center rounded-lg px-2 text-[14px] text-muted active:bg-surface-2"
            >
              取消
            </button>

            <span className="min-w-0 flex-1 truncate px-1 text-center text-[12.5px] text-muted">
              编辑中
            </span>

            <button
              type="button"
              onClick={() => setShowPreview((v) => !v)}
              className="flex h-10 items-center rounded-lg px-2 text-[14px] text-ink-2 active:bg-surface-2"
            >
              {showPreview ? '写' : '预览'}
            </button>

            <button
              type="button"
              onClick={save}
              className="flex h-10 items-center rounded-lg bg-accent px-3 text-[14px] font-medium text-[color:var(--hl-canvas)] active:brightness-95"
            >
              保存
            </button>
          </div>
        </header>

        {showPreview ? (
          <div className="mx-auto w-full max-w-[680px] px-4 py-4">
            <MarkdownBody source={previewSource} />
          </div>
        ) : (
          <textarea
            autoFocus
            value={draft}
            spellCheck={false}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="用 Markdown 写正文，第一行写 # 标题 会和页面标题自动去重"
            className="min-h-[70dvh] w-full flex-1 resize-none bg-canvas px-4 py-4 font-mono text-[15px] leading-relaxed text-ink outline-none placeholder:text-muted/60"
          />
        )}
      </div>
    )
  }

  /* ---------------- 阅读模式 ---------------- */
  return (
    <div className="flex flex-col">
      <header className="pt-safe sticky top-0 z-30 border-b border-line bg-surface/95 backdrop-blur-md">
        <div className="flex h-14 items-center gap-1 px-2">
          <button
            type="button"
            onClick={goBack}
            aria-label="返回"
            className="flex h-11 w-11 items-center justify-center rounded-xl text-ink-2 active:bg-surface-2"
          >
            <Icon name="chevronLeft" className="h-5 w-5" />
          </button>

          <h1 className="min-w-0 flex-1 truncate px-1 text-[14px] font-medium text-ink">{doc.title}</h1>

          {headings.length > 0 && (
            <button
              type="button"
              onClick={() => setOutlineOpen(true)}
              aria-label="目录"
              className="flex h-11 w-11 items-center justify-center rounded-xl text-ink-2 active:bg-surface-2"
            >
              <Icon name="list" className="h-5 w-5" />
            </button>
          )}

          <button
            type="button"
            onClick={startEdit}
            aria-label="编辑"
            className="flex h-11 w-11 items-center justify-center rounded-xl text-ink-2 active:bg-surface-2"
          >
            <Icon name="edit" className="h-[18px] w-[18px]" />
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
      </header>

      <div className="mx-auto w-full max-w-[680px] px-4 pt-4 pb-20">
        {/* 面包屑 */}
        <nav aria-label="位置" className="flex flex-wrap items-center gap-1 text-[12.5px] text-muted">
          <Link to={`/s/${section.id}`} className="inline-flex items-center gap-1 py-1">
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
                className="py-1"
              >
                {folder.title}
              </Link>
            </span>
          ))}
        </nav>

        <h1 className="mt-2 text-[24px] leading-tight font-semibold tracking-tight text-ink">
          {doc.title}
        </h1>

        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2 text-[12px] text-muted">
          <span className="inline-flex items-center gap-1">
            <Icon name="clock" className="h-3.5 w-3.5" />
            {relativeTime(doc.updatedAt)}更新
          </span>
          <span>{words} 字</span>
          <span>约 {readingMinutes(content)} 分钟</span>
        </div>

        {/* 阅读进度：三段式，触控区域做高一点 */}
        <div className="mt-3 inline-flex overflow-hidden rounded-xl border border-line">
          {PROGRESS_ORDER.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setProgress(section.id, doc.id, p)}
              className={cn(
                'h-9 px-3.5 text-[12.5px] transition-colors',
                doc.progress === p
                  ? p === 'mastered'
                    ? 'bg-accent-soft text-ok'
                    : p === 'reading'
                      ? 'bg-accent-soft text-warn'
                      : 'bg-surface-3 text-ink'
                  : 'text-muted active:bg-surface-2',
              )}
            >
              {PROGRESS_META[p].label}
            </button>
          ))}
        </div>

        {/* 标签 */}
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          {doc.tags.length === 0 && <span className="text-[12px] text-muted">没有标签</span>}
          {doc.tags.map((tag) => (
            <span
              key={tag}
              className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-2 py-1 pr-1 pl-2.5 text-[12px] text-ink-2"
            >
              {tag}
              <button
                type="button"
                aria-label={`移除标签 ${tag}`}
                onClick={() => removeTag(tag)}
                className="flex h-6 w-6 items-center justify-center rounded-full text-muted active:bg-surface-3"
              >
                <Icon name="x" className="h-2.5 w-2.5" />
              </button>
            </span>
          ))}
          <button
            type="button"
            onClick={() => void addTag()}
            className="inline-flex h-8 items-center gap-1 rounded-full border border-dashed border-line-strong px-3 text-[12px] text-muted active:bg-surface-2"
          >
            <Icon name="plus" className="h-2.5 w-2.5" />
            标签
          </button>
        </div>

        <div className="mt-6 border-t border-line pt-5">
          {rendered.trim() ? (
            <MarkdownBody source={rendered} />
          ) : (
            <div className="rounded-xl border border-dashed border-line-strong px-6 py-12 text-center">
              <p className="text-sm text-ink">这篇文档还是空的</p>
              <button
                type="button"
                onClick={startEdit}
                className="mt-3 h-10 rounded-lg bg-accent px-4 text-sm font-medium text-[color:var(--hl-canvas)] active:brightness-95"
              >
                开始写
              </button>
            </div>
          )}
        </div>
      </div>

      {outlineOpen && (
        <OutlineSheet
          headings={headings}
          activeId={activeId}
          onJump={(id) => {
            setOutlineOpen(false)
            // 等面板关掉再滚，否则滚动位置会被面板的布局变化带偏
            setTimeout(() => jumpTo(id), 0)
          }}
          onClose={() => setOutlineOpen(false)}
        />
      )}
    </div>
  )
}

/** 底部弹出的目录：手机上比右侧常驻大纲实用 */
function OutlineSheet({
  headings,
  activeId,
  onJump,
  onClose,
}: {
  headings: { id: string; text: string; level: number }[]
  activeId: string
  onJump: (id: string) => void
  onClose: () => void
}) {
  return (
    <div className="fixed inset-0 z-50 flex flex-col justify-end">
      <div className="absolute inset-0 bg-black/50" onClick={onClose} />
      <div className="pb-sheet relative max-h-[70dvh] overflow-y-auto rounded-t-2xl border-t border-line bg-surface px-4 pt-3 shadow-2xl">
        <div className="mb-2 flex items-center justify-between">
          <p className="text-[13px] font-medium text-ink">目录</p>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            className="-mr-1 flex h-10 w-10 items-center justify-center rounded-lg text-muted active:bg-surface-2"
          >
            <Icon name="x" className="h-4 w-4" />
          </button>
        </div>
        <Outline headings={headings} activeId={activeId} onJump={onJump} />
      </div>
    </div>
  )
}
