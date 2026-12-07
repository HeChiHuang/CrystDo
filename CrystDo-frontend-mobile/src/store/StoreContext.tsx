import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type { AppData, DocNode, Progress, Profile, Section, TreeNode } from '../types'
import { createSeedData } from '../seed'
import { loadData, saveData } from './storage'
import { newId } from '../lib/id'
import { isFolder, resolveFolders } from '../lib/tree'

export interface StoreValue {
  data: AppData
  updateProfile: (patch: Partial<Profile>) => void

  addSection: () => string
  updateSection: (sectionId: string, patch: Partial<Pick<Section, 'title' | 'icon'>>) => void
  deleteSection: (sectionId: string) => void
  moveSection: (sectionId: string, dir: -1 | 1) => void

  addFolder: (sectionId: string, path: string[]) => string
  addDoc: (sectionId: string, path: string[]) => string
  renameNode: (sectionId: string, nodeId: string, title: string) => void
  deleteNode: (sectionId: string, nodeId: string) => void
  moveNode: (sectionId: string, nodeId: string, dir: -1 | 1) => void

  setProgress: (sectionId: string, nodeId: string, progress: Progress) => void
  setTags: (sectionId: string, nodeId: string, tags: string[]) => void
  setContent: (docId: string, markdown: string) => void
  getContent: (docId: string) => string

  replaceAll: (data: AppData) => void
  resetToSeed: () => void
}

const StoreContext = createContext<StoreValue | null>(null)

/** 收集一棵子树里的所有 doc id，删除时用来清正文 */
function collectDocIds(node: TreeNode, acc: string[] = []): string[] {
  if (isFolder(node)) node.children.forEach((child) => collectDocIds(child, acc))
  else acc.push(node.id)
  return acc
}

function sectionOf(data: AppData, sectionId: string): Section | undefined {
  return data.sections.find((s) => s.id === sectionId)
}

/** 在整棵树里找 doc 节点（改正文时同步 updatedAt 用） */
function findDoc(nodes: TreeNode[], docId: string): DocNode | null {
  for (const node of nodes) {
    if (isFolder(node)) {
      const hit = findDoc(node.children, docId)
      if (hit) return hit
    } else if (node.id === docId) {
      return node
    }
  }
  return null
}

function findFolderChildren(data: AppData, sectionId: string, path: string[]): TreeNode[] | null {
  const section = sectionOf(data, sectionId)
  if (!section) return null
  const chain = resolveFolders(section, path)
  if (!chain) return null
  return chain.length === 0 ? section.children : chain[chain.length - 1].children
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<AppData>(() => loadData())
  const latest = useRef(data)
  latest.current = data

  /** 所有写操作都走这里：克隆一份再改，避免手写深层展开 */
  const mutate = useCallback((recipe: (draft: AppData) => void) => {
    setData((prev) => {
      const next = structuredClone(prev)
      recipe(next)
      return next
    })
  }, [])

  // 防抖持久化
  useEffect(() => {
    const timer = setTimeout(() => saveData(data), 400)
    return () => clearTimeout(timer)
  }, [data])

  // 落盘兜底。
  // iOS 上 beforeunload 基本不触发（切后台、上滑杀掉都不会），
  // 所以再加 pagehide 和 visibilitychange 两条：只要页面被藏起来就先写一次。
  useEffect(() => {
    const flush = () => saveData(latest.current)
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flush()
    }
    window.addEventListener('beforeunload', flush)
    window.addEventListener('pagehide', flush)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.removeEventListener('beforeunload', flush)
      window.removeEventListener('pagehide', flush)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [])

  const updateProfile = useCallback(
    (patch: Partial<Profile>) => mutate((d) => void Object.assign(d.profile, patch)),
    [mutate],
  )

  const addSection = useCallback(() => {
    const id = newId('s')
    mutate((d) => {
      d.sections.push({ id, title: '新分区', icon: '📁', children: [] })
    })
    return id
  }, [mutate])

  const updateSection = useCallback(
    (sectionId: string, patch: Partial<Pick<Section, 'title' | 'icon'>>) =>
      mutate((d) => {
        const s = sectionOf(d, sectionId)
        if (s) Object.assign(s, patch)
      }),
    [mutate],
  )

  const deleteSection = useCallback(
    (sectionId: string) =>
      mutate((d) => {
        const target = sectionOf(d, sectionId)
        if (!target) return
        for (const child of target.children) {
          for (const id of collectDocIds(child)) delete d.contents[id]
        }
        d.sections = d.sections.filter((s) => s.id !== sectionId)
      }),
    [mutate],
  )

  const moveSection = useCallback(
    (sectionId: string, dir: -1 | 1) =>
      mutate((d) => {
        const i = d.sections.findIndex((s) => s.id === sectionId)
        const j = i + dir
        if (i < 0 || j < 0 || j >= d.sections.length) return
        ;[d.sections[i], d.sections[j]] = [d.sections[j], d.sections[i]]
      }),
    [mutate],
  )

  const addFolder = useCallback(
    (sectionId: string, path: string[]) => {
      const id = newId('f')
      mutate((d) => {
        const list = findFolderChildren(d, sectionId, path)
        list?.push({ id, type: 'folder', title: '新建目录', children: [] })
      })
      return id
    },
    [mutate],
  )

  const addDoc = useCallback(
    (sectionId: string, path: string[]) => {
      const id = newId('d')
      mutate((d) => {
        const list = findFolderChildren(d, sectionId, path)
        const now = Date.now()
        list?.push({
          id,
          type: 'doc',
          title: '未命名文档',
          tags: [],
          progress: 'unread',
          createdAt: now,
          updatedAt: now,
        })
        d.contents[id] = '# 未命名文档\n\n在右上角点「编辑」开始写。\n'
      })
      return id
    },
    [mutate],
  )

  const renameNode = useCallback(
    (sectionId: string, nodeId: string, title: string) =>
      mutate((d) => {
        const section = sectionOf(d, sectionId)
        if (!section) return
        const target = findNodeIn(section.children, nodeId)
        if (!target) return
        target.title = title
        if (target.type === 'doc') target.updatedAt = Date.now()
      }),
    [mutate],
  )

  const deleteNode = useCallback(
    (sectionId: string, nodeId: string) =>
      mutate((d) => {
        const section = sectionOf(d, sectionId)
        if (!section) return
        const removed = removeFrom(section.children, nodeId)
        if (!removed) return
        for (const id of collectDocIds(removed)) delete d.contents[id]
      }),
    [mutate],
  )

  const moveNode = useCallback(
    (sectionId: string, nodeId: string, dir: -1 | 1) =>
      mutate((d) => {
        const section = sectionOf(d, sectionId)
        if (!section) return
        const siblings = findSiblings(section.children, nodeId)
        if (!siblings) return
        const i = siblings.findIndex((n) => n.id === nodeId)
        const j = i + dir
        if (i < 0 || j < 0 || j >= siblings.length) return
        ;[siblings[i], siblings[j]] = [siblings[j], siblings[i]]
      }),
    [mutate],
  )

  const setProgress = useCallback(
    (sectionId: string, nodeId: string, progress: Progress) =>
      mutate((d) => {
        const section = sectionOf(d, sectionId)
        if (!section) return
        const target = findNodeIn(section.children, nodeId)
        if (target && target.type === 'doc') target.progress = progress
      }),
    [mutate],
  )

  const setTags = useCallback(
    (sectionId: string, nodeId: string, tags: string[]) =>
      mutate((d) => {
        const section = sectionOf(d, sectionId)
        if (!section) return
        const target = findNodeIn(section.children, nodeId)
        if (target && target.type === 'doc') target.tags = tags
      }),
    [mutate],
  )

  const setContent = useCallback(
    (docId: string, markdown: string) =>
      mutate((d) => {
        d.contents[docId] = markdown
        for (const section of d.sections) {
          const hit = findDoc(section.children, docId)
          if (hit) {
            hit.updatedAt = Date.now()
            break
          }
        }
      }),
    [mutate],
  )

  const getContent = useCallback((docId: string) => latest.current.contents[docId] ?? '', [])

  const replaceAll = useCallback((next: AppData) => setData(next), [])

  const resetToSeed = useCallback(() => setData(createSeedData()), [])

  const value = useMemo<StoreValue>(
    () => ({
      data,
      updateProfile,
      addSection,
      updateSection,
      deleteSection,
      moveSection,
      addFolder,
      addDoc,
      renameNode,
      deleteNode,
      moveNode,
      setProgress,
      setTags,
      setContent,
      getContent,
      replaceAll,
      resetToSeed,
    }),
    [
      data,
      updateProfile,
      addSection,
      updateSection,
      deleteSection,
      moveSection,
      addFolder,
      addDoc,
      renameNode,
      deleteNode,
      moveNode,
      setProgress,
      setTags,
      setContent,
      getContent,
      replaceAll,
      resetToSeed,
    ],
  )

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>
}

export function useStore(): StoreValue {
  const ctx = useContext(StoreContext)
  if (!ctx) throw new Error('useStore 必须在 <StoreProvider> 内使用')
  return ctx
}

/* ---------------- 树操作小工具 ---------------- */

function findNodeIn(nodes: TreeNode[], id: string): TreeNode | null {
  for (const node of nodes) {
    if (node.id === id) return node
    if (isFolder(node)) {
      const hit = findNodeIn(node.children, id)
      if (hit) return hit
    }
  }
  return null
}

function findSiblings(nodes: TreeNode[], id: string): TreeNode[] | null {
  if (nodes.some((n) => n.id === id)) return nodes
  for (const node of nodes) {
    if (isFolder(node)) {
      const hit = findSiblings(node.children, id)
      if (hit) return hit
    }
  }
  return null
}

function removeFrom(nodes: TreeNode[], id: string): TreeNode | null {
  const i = nodes.findIndex((n) => n.id === id)
  if (i >= 0) {
    const [removed] = nodes.splice(i, 1)
    return removed
  }
  for (const node of nodes) {
    if (isFolder(node)) {
      const hit = removeFrom(node.children, id)
      if (hit) return hit
    }
  }
  return null
}
