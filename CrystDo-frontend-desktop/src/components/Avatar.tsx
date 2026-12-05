import type { Profile } from '../types'
import { cn } from '../lib/cn'

const PALETTE: Array<[string, string]> = [
  ['#4d6bfe', '#8b5cff'],
  ['#12a594', '#3fbf7f'],
  ['#f5a524', '#ef6b4d'],
  ['#e05f9b', '#9b6bff'],
  ['#22b8cf', '#4d6bfe'],
  ['#7cb342', '#12a594'],
]

function hash(text: string): number {
  let h = 0
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) >>> 0
  return h
}

/** 头像：有图片地址显示图片，否则用首字 + 渐变块，不依赖任何图片资源 */
export function Avatar({
  profile,
  size = 28,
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
        className={cn('shrink-0 rounded-full object-cover', className)}
        style={{ width: size, height: size }}
      />
    )
  }

  return (
    <div
      aria-hidden="true"
      className={cn('flex shrink-0 items-center justify-center rounded-full font-semibold text-white select-none', className)}
      style={{
        width: size,
        height: size,
        fontSize: Math.round(size * 0.44),
        backgroundImage: `linear-gradient(135deg, ${c1}, ${c2})`,
      }}
    >
      {initial}
    </div>
  )
}
