import type { AppData, Profile, Section, TreeNode } from '../types'
import { createSeedData } from '../seed'

/** 浏览器里预览时的兜底 key；Electron 里数据在 data/library.json */
const BROWSER_KEY = 'hl.data.v1'
const THEME_KEY = 'hl.theme'

export { THEME_KEY }

/** 读取数据：优先走 Electron 主进程，没有桥就退回 localStorage */
export async function loadData(): Promise<AppData> {
  try {
    if (window.hl) {
      const text = await window.hl.loadData()
      if (!text) return createSeedData()
      return normalize(safeParse(text)) ?? createSeedData()
    }
    const text = localStorage.getItem(BROWSER_KEY)
    if (!text) return createSeedData()
    return normalize(safeParse(text)) ?? createSeedData()
  } catch (err) {
    console.warn('[hl] 读取失败，使用示例数据', err)
    return createSeedData()
  }
}

export async function saveData(data: AppData): Promise<void> {
  const text = JSON.stringify(data)
  try {
    if (window.hl) {
      await window.hl.saveData(text)
      return
    }
    localStorage.setItem(BROWSER_KEY, text)
  } catch (err) {
    console.warn('[hl] 保存失败', err)
  }
}

/** 同步保存：窗口关闭前尽力落盘 */
export function saveDataSync(data: AppData): void {
  const text = JSON.stringify(data)
  if (window.hl) void window.hl.saveData(text)
  else localStorage.setItem(BROWSER_KEY, text)
}

function safeParse(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

/** 宽容地把外部 JSON 补齐成合法结构，形状不对就返回 null */
export function normalize(input: unknown): AppData | null {
  if (!input || typeof input !== 'object') return null
  const obj = input as Record<string, unknown>
  if (!Array.isArray(obj.sections)) return null

  const sections: Section[] = obj.sections.map((s, i) => {
    const sec = (s ?? {}) as Record<string, unknown>
    return {
      id: typeof sec.id === 'string' && sec.id ? sec.id : `s_${i}`,
      title: typeof sec.title === 'string' ? sec.title : '未命名分区',
      icon: typeof sec.icon === 'string' ? sec.icon : '📁',
      children: normalizeNodes(sec.children),
    }
  })

  const rawProfile = (obj.profile ?? {}) as Record<string, unknown>
  const profile: Profile = {
    name: typeof rawProfile.name === 'string' ? rawProfile.name : '我',
    handle: typeof rawProfile.handle === 'string' ? rawProfile.handle : 'me',
    bio: typeof rawProfile.bio === 'string' ? rawProfile.bio : '',
    avatar: typeof rawProfile.avatar === 'string' ? rawProfile.avatar : '',
  }

  const contents: Record<string, string> = {}
  const rawContents = (obj.contents ?? {}) as Record<string, unknown>
  for (const [key, value] of Object.entries(rawContents)) {
    if (typeof value === 'string') contents[key] = value
  }

  return { version: 1, profile, sections, contents }
}

function normalizeNodes(input: unknown): TreeNode[] {
  if (!Array.isArray(input)) return []
  const out: TreeNode[] = []

  for (const raw of input) {
    if (!raw || typeof raw !== 'object') continue
    const node = raw as Record<string, unknown>

    if (node.type === 'folder') {
      out.push({
        id: typeof node.id === 'string' && node.id ? node.id : `f_${Math.random().toString(36).slice(2, 9)}`,
        type: 'folder',
        title: typeof node.title === 'string' ? node.title : '未命名目录',
        children: normalizeNodes(node.children),
      })
    } else {
      const progress = node.progress
      out.push({
        id: typeof node.id === 'string' && node.id ? node.id : `d_${Math.random().toString(36).slice(2, 9)}`,
        type: 'doc',
        title: typeof node.title === 'string' ? node.title : '未命名文档',
        tags: Array.isArray(node.tags) ? node.tags.filter((t): t is string => typeof t === 'string') : [],
        progress: progress === 'reading' || progress === 'mastered' ? progress : 'unread',
        createdAt: typeof node.createdAt === 'number' ? node.createdAt : Date.now(),
        updatedAt: typeof node.updatedAt === 'number' ? node.updatedAt : Date.now(),
      })
    }
  }

  return out
}

/** 导出成 .json 文件（Electron 会弹系统保存框） */
export function downloadJson(data: AppData): void {
  const stamp = new Date().toISOString().slice(0, 10)
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `crystdo-${stamp}.json`
  a.click()
  URL.revokeObjectURL(url)
}
