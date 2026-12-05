import type { DocNode, FolderNode, Section, TreeNode } from '../types'

export function isFolder(n: TreeNode | undefined | null): n is FolderNode {
  return !!n && n.type === 'folder'
}

export function isDoc(n: TreeNode | undefined | null): n is DocNode {
  return !!n && n.type === 'doc'
}

/** 递归找出某个节点所在位置，用于重命名 / 删除 / 移动 */
export interface Located {
  section: Section
  ancestors: FolderNode[]
  node: TreeNode
  siblings: TreeNode[]
  index: number
}

export function locate(section: Section, id: string): Located | null {
  const walk = (nodes: TreeNode[], ancestors: FolderNode[]): Located | null => {
    for (let i = 0; i < nodes.length; i++) {
      const node = nodes[i]
      if (node.id === id) {
        return { section, ancestors, node, siblings: nodes, index: i }
      }
      if (isFolder(node)) {
        const hit = walk(node.children, [...ancestors, node])
        if (hit) return hit
      }
    }
    return null
  }
  return walk(section.children, [])
}

export function locateInAll(sections: Section[], id: string): Located | null {
  for (const section of sections) {
    const hit = locate(section, id)
    if (hit) return hit
  }
  return null
}

/** 统计一个目录下的文档数（递归） */
export function countDocs(node: TreeNode): number {
  if (isDoc(node)) return 1
  return node.children.reduce((sum, child) => sum + countDocs(child), 0)
}

export function countByProgress(node: TreeNode): { unread: number; reading: number; mastered: number } {
  const acc = { unread: 0, reading: 0, mastered: 0 }
  const walk = (n: TreeNode) => {
    if (isDoc(n)) acc[n.progress] += 1
    else n.children.forEach(walk)
  }
  walk(node)
  return acc
}

/** 某个分区里出现过的所有标签（按出现次数倒序） */
export function collectTags(section: Section): { tag: string; count: number }[] {
  const counts = new Map<string, number>()
  const walk = (n: TreeNode) => {
    if (isDoc(n)) {
      for (const tag of n.tags) counts.set(tag, (counts.get(tag) ?? 0) + 1)
    } else {
      n.children.forEach(walk)
    }
  }
  section.children.forEach(walk)
  return [...counts.entries()]
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, 'zh-CN'))
}

export interface DocRef {
  doc: DocNode
  section: Section
  folders: FolderNode[]
}

/** 把整棵树拍平成文档列表，用于全局搜索 */
export function flattenDocs(sections: Section[]): DocRef[] {
  const out: DocRef[] = []
  for (const section of sections) {
    const walk = (nodes: TreeNode[], folders: FolderNode[]) => {
      for (const n of nodes) {
        if (isDoc(n)) out.push({ doc: n, section, folders })
        else walk(n.children, [...folders, n])
      }
    }
    walk(section.children, [])
  }
  return out
}

/** 按 folder id 链解析出目录，任何一环断了就返回 null */
export function resolveFolders(section: Section, ids: string[]): FolderNode[] | null {
  const chain: FolderNode[] = []
  let level: TreeNode[] = section.children
  for (const id of ids) {
    const node: TreeNode | undefined = level.find((n) => n.id === id)
    if (!isFolder(node)) return null
    chain.push(node)
    level = node.children
  }
  return chain
}

/** 生成某目录（或分区根）在页面上的子节点 */
export function childrenOf(section: Section, folders: FolderNode[]): TreeNode[] {
  return folders.length === 0 ? section.children : folders[folders.length - 1].children
}
