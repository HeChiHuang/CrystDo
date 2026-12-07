import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { cn } from '../lib/cn'

/* ---------------- 图标 ---------------- */

const ICONS = {
  search: (
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="m19.5 19.5-3.2-3.2" />
    </>
  ),
  plus: <path d="M12 5.5v13M5.5 12h13" />,
  more: (
    <>
      <circle cx="5.5" cy="12" r="1.3" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1.3" fill="currentColor" stroke="none" />
      <circle cx="18.5" cy="12" r="1.3" fill="currentColor" stroke="none" />
    </>
  ),
  chevronRight: <path d="m9.5 6 6 6-6 6" />,
  chevronDown: <path d="m6 9.5 6 6 6-6" />,
  check: <path d="m4.5 12.5 4.5 4.5L19.5 6.5" />,
  x: <path d="M6 6l12 12M18 6 6 18" />,
  edit: (
    <>
      <path d="M4 20h4l10-10a2.7 2.7 0 0 0-4-4L4 16v4Z" />
      <path d="m13.5 6.5 4 4" />
    </>
  ),
  trash: (
    <>
      <path d="M4 7h16M9 7V4.5h6V7" />
      <path d="M6 7l1 13h10l1-13" />
    </>
  ),
  download: (
    <>
      <path d="M12 4v10.5" />
      <path d="m7.5 10.5 4.5 4.5 4.5-4.5" />
      <path d="M5 20h14" />
    </>
  ),
  upload: (
    <>
      <path d="M12 19.5V9" />
      <path d="m7.5 13.5 4.5-4.5 4.5 4.5" />
      <path d="M5 4h14" />
    </>
  ),
  moon: <path d="M20 14.2A8.2 8.2 0 0 1 9.8 4 8.2 8.2 0 1 0 20 14.2Z" />,
  sun: (
    <>
      <circle cx="12" cy="12" r="3.8" />
      <path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.2 5.2l1.5 1.5M17.3 17.3l1.5 1.5M18.8 5.2l-1.5 1.5M6.7 17.3l-1.5 1.5" />
    </>
  ),
  folder: <path d="M3 7.5A1.5 1.5 0 0 1 4.5 6h4l1.8 2.2h8.2A1.5 1.5 0 0 1 20 9.7v8.8a1.5 1.5 0 0 1-1.5 1.5h-14A1.5 1.5 0 0 1 3 18.5v-11Z" />,
  file: (
    <>
      <path d="M6.5 3.5h6.5l4.5 4.5v12.5h-11v-17Z" />
      <path d="M13 3.5V8h4.5" />
    </>
  ),
  arrowUp: <path d="M12 19V5.5m0 0-5 5m5-5 5 5" />,
  arrowDown: <path d="M12 5v13.5m0 0 5-5m-5 5-5-5" />,
  clock: (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M12 7.5V12l3 1.8" />
    </>
  ),
  tag: (
    <>
      <path d="M4 4h6.8l9.2 9.2-6.8 6.8L4 10.8V4Z" />
      <circle cx="8" cy="8" r="1.2" fill="currentColor" stroke="none" />
    </>
  ),
  refresh: (
    <>
      <path d="M20 11a8 8 0 1 0-2.4 5.8" />
      <path d="M20 4.5V11h-6.5" />
    </>
  ),
  winMin: <path d="M4.5 12.5h15" />,
  winMax: <rect x="5.5" y="5.5" width="13" height="13" rx="1.2" />,
  winRestore: (
    <>
      <rect x="4.5" y="8" width="11" height="11" rx="1.2" />
      <path d="M8.5 8V5.8A1.3 1.3 0 0 1 9.8 4.5h8.4a1.3 1.3 0 0 1 1.3 1.3v8.4a1.3 1.3 0 0 1-1.3 1.3H16" />
    </>
  ),
  winClose: <path d="M6 6l12 12M18 6 6 18" />,
  book: (
    <>
      <path d="M4 5.5A1.5 1.5 0 0 1 5.5 4H10a2.5 2.5 0 0 1 2 1 2.5 2.5 0 0 1 2-1h4.5A1.5 1.5 0 0 1 20 5.5v13a1 1 0 0 1-1.5.9A7 7 0 0 0 12 19a7 7 0 0 0-6.5.4A1 1 0 0 1 4 18.5v-13Z" />
    </>
  ),
  sidebar: <path d="M4 5.5h16v13H4v-13ZM9.5 5.5v13" />,
  graph: (
    <>
      <circle cx="6.5" cy="6.5" r="2.1" />
      <circle cx="18" cy="10" r="2.1" />
      <circle cx="11.5" cy="18" r="2.1" />
      <path d="m8.4 7.5 7.4 1.5M7.7 8.4l3 7.4M16.1 11.6l-3 4.6" />
    </>
  ),
  gear: (
    <>
      <circle cx="12" cy="12" r="3.1" />
      <path d="M12 3.6v2.2M12 18.2v2.2M3.6 12h2.2M18.2 12h2.2M6.1 6.1l1.6 1.6M16.3 16.3l1.6 1.6M17.9 6.1l-1.6 1.6M7.7 16.3l-1.6 1.6" />
    </>
  ),
  arrowLeft: <path d="M15 5 8 12l7 7" />,
  home: (
    <>
      <path d="m4.5 10.5 7.5-6 7.5 6" />
      <path d="M6.5 9.5V19h11V9.5" />
      <path d="M10.5 19v-4.5h3V19" />
    </>
  ),
  calendar: (
    <>
      <rect x="4" y="5.5" width="16" height="14" rx="2" />
      <path d="M4 10h16M8.5 3.5v4M15.5 3.5v4" />
    </>
  ),
  sparkle: (
    <>
      <path d="M12 3.6 13.5 9l5.4 1.5-5.4 1.5L12 17.4l-1.5-5.4L5.1 10.5 10.5 9 12 3.6Z" />
      <path d="m18.4 15.4.6 1.9 1.9.6-1.9.6-.6 1.9-.6-1.9-1.9-.6 1.9-.6.6-1.9Z" />
    </>
  ),

} satisfies Record<string, ReactNode>

export type IconName = keyof typeof ICONS

export function Icon({
  name,
  className,
  strokeWidth = 1.6,
}: {
  name: IconName
  className?: string
  strokeWidth?: number
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={cn('h-4 w-4 shrink-0', className)}
    >
      {ICONS[name]}
    </svg>
  )
}

/* ---------------- 按钮 ---------------- */

type Variant = 'primary' | 'ghost' | 'subtle' | 'danger'

const VARIANTS: Record<Variant, string> = {
  primary: 'bg-accent text-white hover:brightness-110',
  ghost: 'text-dim hover:bg-panel2 hover:text-fg',
  subtle: 'bg-panel2 text-fg2 border border-line hover:border-line2 hover:text-fg',
  danger: 'text-danger hover:bg-danger-soft',
}

export function Button({
  variant = 'subtle',
  className,
  children,
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <button
      type="button"
      className={cn(
        'inline-flex h-7 items-center justify-center gap-1.5 rounded-md px-2.5 text-[12.5px] whitespace-nowrap transition-colors',
        'disabled:cursor-not-allowed disabled:opacity-40',
        VARIANTS[variant],
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  )
}

export function IconButton({
  className,
  label,
  children,
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      className={cn(
        'inline-flex h-6 w-6 items-center justify-center rounded-md text-dim transition-colors',
        'hover:bg-panel3 hover:text-fg',
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  )
}

/* ---------------- 下拉菜单 ---------------- */

export interface MenuItem {
  label: string
  icon?: IconName
  onSelect: () => void
  danger?: boolean
  disabled?: boolean
  dividerBefore?: boolean
}

export function Dropdown({
  trigger,
  items,
  align = 'right',
  triggerLabel = '更多操作',
  className,
}: {
  trigger?: ReactNode
  items: MenuItem[]
  align?: 'left' | 'right'
  triggerLabel?: string
  className?: string
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div className={cn('relative', className)} ref={ref}>
      <button
        type="button"
        aria-label={triggerLabel}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={(e) => {
          e.stopPropagation()
          e.preventDefault()
          setOpen((v) => !v)
        }}
        className={cn(
          'inline-flex h-6 w-6 items-center justify-center rounded-md text-dim transition-colors',
          'hover:bg-panel3 hover:text-fg',
          open && 'bg-panel3 text-fg',
        )}
      >
        {trigger ?? <Icon name="more" />}
      </button>

      {open && (
        <div
          role="menu"
          className={cn(
            'absolute z-40 mt-1 min-w-[160px] rounded-lg border border-line bg-panel p-1 shadow-[var(--hl-shadow)]',
            align === 'right' ? 'right-0' : 'left-0',
          )}
        >
          {items.map((item) => (
            <div key={item.label}>
              {item.dividerBefore && <div className="my-1 h-px bg-line" />}
              <button
                type="button"
                role="menuitem"
                disabled={item.disabled}
                onClick={(e) => {
                  e.stopPropagation()
                  setOpen(false)
                  item.onSelect()
                }}
                className={cn(
                  'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[12.5px] transition-colors',
                  'disabled:cursor-not-allowed disabled:opacity-35',
                  item.danger
                    ? 'text-danger hover:bg-danger-soft'
                    : 'text-fg2 hover:bg-panel2 hover:text-fg',
                )}
              >
                {item.icon && <Icon name={item.icon} className="h-3.5 w-3.5 opacity-70" />}
                {item.label}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

/* ---------------- 弹窗 ---------------- */

export function Modal({
  open,
  title,
  description,
  onClose,
  children,
  footer,
  width = 420,
}: {
  open: boolean
  title: string
  description?: string
  onClose: () => void
  children?: ReactNode
  footer?: ReactNode
  width?: number
}) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 p-4 pt-[14vh]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        style={{ width }}
        className="max-w-full rounded-xl border border-line bg-panel p-4 shadow-[var(--hl-shadow)]"
      >
        <div className="mb-3 flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-[13.5px] font-semibold text-fg">{title}</h2>
            {description && <p className="mt-1 text-[12px] leading-relaxed text-dim">{description}</p>}
          </div>
          <IconButton label="关闭" onClick={onClose}>
            <Icon name="x" className="h-3.5 w-3.5" />
          </IconButton>
        </div>
        {children}
        {footer && <div className="mt-4 flex justify-end gap-2">{footer}</div>}
      </div>
    </div>,
    document.body,
  )
}

/* ---------------- 输入 ---------------- */

export function TextInput({ className, ...rest }: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cn(
        'h-8 w-full rounded-md border border-line bg-bg px-2.5 text-[12.5px] text-fg outline-none transition-colors',
        'placeholder:text-dim/70 focus:border-accent',
        className,
      )}
      {...rest}
    />
  )
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="mb-2.5 block">
      <span className="mb-1 block text-[11px] font-medium text-dim">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[11px] text-dim">{hint}</span>}
    </label>
  )
}
