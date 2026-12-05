import type { Heading } from '../lib/md'
import { cn } from '../lib/cn'

/** 右侧大纲：跟随滚动高亮当前标题 */
export function Outline({
  headings,
  activeId,
  onJump,
}: {
  headings: Heading[]
  activeId: string
  onJump: (id: string) => void
}) {
  if (headings.length === 0) {
    return <p className="text-xs leading-relaxed text-muted">这篇文档还没有标题层级，正文里加几个 `##` 就会出现大纲。</p>
  }

  return (
    <nav aria-label="文档大纲">
      <ul className="space-y-0.5 border-l border-line">
        {headings.map((h) => {
          const active = h.id === activeId
          return (
            <li key={h.id}>
              <button
                type="button"
                onClick={() => onJump(h.id)}
                style={{ paddingLeft: 8 + (h.level - 1) * 10 }}
                className={cn(
                  '-ml-px block w-full truncate border-l py-1 pr-1 text-left text-[12.5px] leading-snug transition-colors',
                  active
                    ? 'border-accent font-medium text-ink'
                    : 'border-transparent text-muted hover:border-line-strong hover:text-ink-2',
                )}
                title={h.text}
              >
                {h.text}
              </button>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
