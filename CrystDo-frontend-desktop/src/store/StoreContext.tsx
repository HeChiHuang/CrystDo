import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type { AppData, DocNode, Progress, Profile, Section, TreeNode } from '../types'
import { createSeedData } from '../seed'
import { loadData, saveData, saveDataSync } from './storage'
import { initialize, overwriteServer as overwriteRemote, pullServer, push, schedule, subscribeSync } from './sync'
import type { SyncStatus } from './sync'
import { newId } from '../lib/id'
import { isFolder, resolveFolders } from '../lib/tree'

export interface StoreValue {
  data: AppData
  dataPath: string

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

  /** 同步状态：off = 未登录/本地模式 */
  syncStatus: SyncStatus
  syncNow: () => void
  pullFromServer: () => Promise<void>
  overwriteServer: () => Promise<void>
}

const StoreContext = createContext<StoreValue | null>(null)

function collectDocIds(node: TreeNode, acc: string[] = []): string[] {
  if (isFolder(node)) node.children.forEach((child) => collectDocIds(child, acc))
  else acc.push(node.id)
  return acc
}

function sectionOf(data: AppData, sectionId: string): Section | undefined {
  return data.sections.find((s) => s.id === sectionId)
}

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
  const [data, setData] = useState<AppData | null>(null)
  const [dataPath, setDataPath] = useState('')
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('off')
  const latest = useRef<AppData | null>(null)
  const initialized = useRef(false)
  latest.current = data

  useEffect(() => subscribeSync(setSyncStatus), [])

  // 启动时从磁盘（或 localStorage）读一次，然后尝试连后端
  useEffect(() => {
    let alive = true
    void (async () => {
      const loaded = await loadData()
      if (!alive) return
      setData(loaded)
      if (window.hl) setDataPath(await window.hl.dataPath())

      const remote = await initialize(loaded)
      if (!alive) return
      if (remote) setData(remote)
      initialized.current = true
    })()
    return () => {
      alive = false
    }
  }, [])

  // 登录/退出后重新连一次（设置页会派发这个事件）
  useEffect(() => {
    const onAuth = () => {
      const current = latest.current
      if (!current) return
      void (async () => {
        const remote = await initialize(current)
        if (remote) setData(remote)
      })()
    }
    window.addEventListener('crystdo:auth-changed', onAuth)
    return () => window.removeEventListener('crystdo:auth-changed', onAuth)
  }, [])

  // 防抖写盘
  useEffect(() => {
    if (!data) return
    const timer = setTimeout(() => void saveData(data), 350)
    return () => clearTimeout(timer)
  }, [data])

  // 本地改了就排队同步（防抖 2 秒）
  useEffect(() => {
    if (!data || !initialized.current) return
    schedule(data)
  }, [data])

  // 关窗口前把没写完的那一次补上
  useEffect(() => {
    const flush = () => {
      if (latest.current) saveDataSync(latest.current)
    }
    window.addEventListener('beforeunload', flush)
    return () => window.removeEventListener('beforeunload', flush)
  }, [])

  const mutate = useCallback((recipe: (draft: AppData) => void) => {
    setData((prev) => {
      if (!prev) return prev
      const next = structuredClone(prev)
      recipe(next)
      return next
    })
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
        d.contents[id] = ''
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

  const getContent = useCallback((docId: string) => latest.current?.contents[docId] ?? '', [])

  const replaceAll = useCallback((next: AppData) => setData(next), [])

  const resetToSeed = useCallback(() => setData(createSeedData()), [])

  const syncNow = useCallback(() => {
    if (latest.current) void push(latest.current)
  }, [])

  const pullFromServer = useCallback(async () => {
    const current = latest.current
    if (!current) return
    const remote = await pullServer(current)
    if (remote) setData(remote)
  }, [])

  const overwriteServer = useCallback(async () => {
    if (latest.current) await overwriteRemote(latest.current)
  }, [])

  const value = useMemo<StoreValue | null>(
    () =>
      data
        ? {
            data,
            dataPath,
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
            syncStatus,
            syncNow,
            pullFromServer,
            overwriteServer,
          }
        : null,
    [
      data,
      dataPath,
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
      syncStatus,
      syncNow,
      pullFromServer,
      overwriteServer,
    ],
  )

  // 数据还没到位时给一个极简的启动画面，避免各组件处理 null
  if (!value) {
    return (
      <div className="flex h-full items-center justify-center bg-bg text-dim">
        <span className="text-[12px] tracking-wide">正在打开学习库…</span>
      </div>
    )
  }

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
