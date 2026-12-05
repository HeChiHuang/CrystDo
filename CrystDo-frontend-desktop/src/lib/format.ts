/** 相对时间：刚刚 / 3 分钟前 / 昨天 / 2026-11-20 */
export function relativeTime(ts: number): string {
  const diff = Date.now() - ts
  const min = 60_000
  const hour = 60 * min
  const day = 24 * hour

  if (diff < min) return '刚刚'
  if (diff < hour) return `${Math.floor(diff / min)} 分钟前`
  if (diff < day) return `${Math.floor(diff / hour)} 小时前`
  if (diff < 2 * day) return '昨天'
  if (diff < 30 * day) return `${Math.floor(diff / day)} 天前`

  const d = new Date(ts)
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${mm}-${dd}`
}

/** 字数统计：中文按字、英文按词，粗略够用 */
export function countWords(text: string): number {
  if (!text) return 0
  const cjk = (text.match(/[\u4e00-\u9fa5]/g) ?? []).length
  const latin = (text.match(/[a-zA-Z0-9_]+/g) ?? []).length
  return cjk + latin
}

/** 预计阅读分钟数，中文约 400 字/分钟 */
export function readingMinutes(text: string): number {
  return Math.max(1, Math.round(countWords(text) / 400))
}
