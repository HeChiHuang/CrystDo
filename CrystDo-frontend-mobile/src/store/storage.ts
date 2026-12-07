import type { AppData, Profile, Section, TreeNode } from '../types'
import { createSeedData } from '../seed'

const DATA_KEY = 'hl.data.v1'

/** 从 localStorage 读取；没有/损坏/版本不符都回落到种子数据 */
export function loadData(): AppData {
  try {
    const raw = localStorage.getItem(DATA_KEY)
    if (!raw) return createSeedData()
    const parsed = JSON.parse(raw)
    return normalize(parsed) ?? createSeedData()
  } catch {
    return createSeedData()
  }
}

export function saveData(data: AppData): void {
  try {
    localStorage.setItem(DATA_KEY, JSON.stringify(data))
  } catch (err) {
    console.warn('[hl] 保存失败，可能是空间不足', err)
  }
}

export function clearData(): void {
  try {
    localStorage.removeItem(DATA_KEY)
  } catch {
    /* ignore */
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

/** 导出成 .json 文件下载 */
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

/**
 * 备份导出。
 * iOS 装成主屏应用之后，<a download> 经常没反应（没有下载目录），
 * 所以优先走系统分享面板：可以「存储到文件」、发微信、AirDrop 给自己。
 */
export async function shareJson(data: AppData): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const stamp = new Date().toISOString().slice(0, 10)
  const fileName = `crystdo-${stamp}.json`
  const text = JSON.stringify(data, null, 2)

  const nav = navigator as Navigator & { canShare?: (data: ShareData) => boolean }
  try {
    const file = new File([text], fileName, { type: 'application/json' })
    if (typeof nav.canShare === 'function' && nav.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: 'CrystDo 备份' })
      return 'shared'
    }
  } catch {
    // 用户取消分享也会走到这里，不当作错误
    return 'cancelled'
  }

  downloadJson(data)
  return 'downloaded'
}
