import type { Profile } from '../types'
import { cn } from '../lib/cn'

const PALETTE: Array<[string, string]> = [
  ['#4f8cff', '#7c5cff'],
  ['#22c55e', '#0ea5a3'],
  ['#f59e0b', '#ef4444'],
  ['#ec4899', '#8b5cf6'],
  ['#06b6d4', '#3b82f6'],
  ['#84cc16', '#14b8a6'],
]

function hash(text: string): number {
  let h = 0
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) >>> 0
  return h
}

/**
 * 头像：有图片地址就显示图片，否则用名字首字 + 渐变色块。
 * 不依赖任何图片资源，离线也能看。
 */
export function Avatar({
  profile,
  size = 44,
  className,
}: {
  profile: Profile
  size?: number
  className?: string
}) {
  const initial = (profile.name || '我').trim().slice(0, 1).toUpperCase()
  const [c1, c2] = PALETTE[hash(profile.name || 'me') % PALETTE.length]

  if (profile.avatar) {
    return (
      <img
        src={profile.avatar}
        alt={profile.name}
        width={size}
        height={size}
        className={cn('shrink-0 rounded-full border border-line object-cover', className)}
        style={{ width: size, height: size }}
      />
    )
  }

  return (
    <div
      aria-hidden="true"
      className={cn(
        'flex shrink-0 items-center justify-center rounded-full font-semibold text-white shadow-inner select-none',
        className,
      )}
      style={{
        width: size,
        height: size,
        fontSize: Math.round(size * 0.42),
        backgroundImage: `linear-gradient(135deg, ${c1}, ${c2})`,
      }}
    >
      {initial}
    </div>
  )
}
