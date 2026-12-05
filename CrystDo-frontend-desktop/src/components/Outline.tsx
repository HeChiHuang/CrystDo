import type { Heading } from '../lib/md'
import { cn } from '../lib/cn'

/** 右侧大纲：跟随滚动高亮 */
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
    return <p className="px-1 text-[11.5px] leading-relaxed text-dim">正文里加几个 ## 就会出现大纲</p>
  }

  return (
    <nav aria-label="文档大纲">
      <ul className="space-y-px border-l border-line">
        {headings.map((h) => {
          const active = h.id === activeId
          return (
            <li key={h.id}>
              <button
                type="button"
                onClick={() => onJump(h.id)}
                style={{ paddingLeft: 8 + (h.level - 1) * 9 }}
                className={cn(
                  '-ml-px block w-full truncate border-l py-[3px] pr-1 text-left text-[11.5px] leading-snug transition-colors',
                  active
                    ? 'border-accent font-medium text-fg'
                    : 'border-transparent text-dim hover:border-line2 hover:text-fg2',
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
