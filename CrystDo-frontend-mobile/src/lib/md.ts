import GithubSlugger from 'github-slugger'

export interface Heading {
  level: number
  text: string
  id: string
}

/** 去掉标题里的行内标记，得到纯文本（rehype-slug 就是按纯文本生成 id 的） */
function plainText(raw: string): string {
  return raw
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/(\*\*|__)(.*?)\1/g, '$2')
    .replace(/(\*|_)(.*?)\1/g, '$2')
    .replace(/~~(.*?)~~/g, '$1')
    .replace(/<[^>]+>/g, '')
    .trim()
}

/**
 * 从 Markdown 里抽出标题，忽略 ``` 代码块里的 #。
 * id 用 github-slugger 生成，与 rehype-slug 渲染出来的锚点一致。
 */
export function extractHeadings(markdown: string): Heading[] {
  const slugger = new GithubSlugger()
  const headings: Heading[] = []
  let inFence = false
  let fenceMark = ''

  for (const line of markdown.split(/\r?\n/)) {
    const fence = line.match(/^\s{0,3}(`{3,}|~{3,})/)
    if (fence) {
      if (!inFence) {
        inFence = true
        fenceMark = fence[1][0]
      } else if (fence[1][0] === fenceMark) {
        inFence = false
      }
      continue
    }
    if (inFence) continue

    const m = line.match(/^\s{0,3}(#{1,4})\s+(.*?)\s*#*\s*$/)
    if (!m) continue

    const text = plainText(m[2])
    if (!text) continue
    headings.push({ level: m[1].length, text, id: slugger.slug(text) })
  }

  return headings
}

/** 取正文前若干字做摘要，去掉 Markdown 符号 */
export function excerpt(markdown: string, max = 70): string {
  const text = markdown
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/^\s{0,3}#{1,6}\s+.*$/gm, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[>*_`~|-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return text.length > max ? `${text.slice(0, max)}…` : text
}

/**
 * 去掉正文开头那个和文档标题重复的一级标题。
 * 因为页面上已经有一个大标题了，正文里再来一个「# 同名标题」会重复。
 * 只处理第一行就是 `# 标题` 且与文档标题一致的情况，别的一律不动。
 */
export function stripLeadingTitle(markdown: string, title: string): string {
  if (!markdown || !title) return markdown

  const lines = markdown.split(/\r?\n/)
  const firstIndex = lines.findIndex((line) => line.trim() !== '')
  if (firstIndex === -1) return markdown

  const match = lines[firstIndex].match(/^\s{0,3}#\s+(.*?)\s*#*\s*$/)
  if (!match) return markdown

  if (plainText(match[1]) !== title.trim()) return markdown

  const rest = lines.slice(firstIndex + 1)
  while (rest.length > 0 && rest[0].trim() === '') rest.shift()
  return rest.join('\n')
}
