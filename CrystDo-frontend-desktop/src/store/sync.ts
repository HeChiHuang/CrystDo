import type { AppData, Profile, Section } from '../types'
import { normalize } from './storage'
import { ApiError, api, getAccessToken } from '../api/client'
import type { LibrarySnapshot } from '../api/client'

/**
 * 整库同步引擎。
 *
 * 原则：本地写入永远优先、永远成功；同步只是「顺便」。
 * - 启动：GET 服务端，空库且本地有数据就上传；否则以服务端为准
 * - 保存：防抖 2 秒 PUT，带 base_version
 * - 409：进入 conflict，由用户决定拉取还是覆盖
 */

export type SyncStatus = 'off' | 'syncing' | 'synced' | 'pending' | 'conflict'

type Listener = (status: SyncStatus) => void

let status: SyncStatus = 'off'
let baseVersion: number | null = null
let conflictVersion: number | null = null
let timer: ReturnType<typeof setTimeout> | null = null
const listeners = new Set<Listener>()

export function subscribeSync(listener: Listener): () => void {
  listeners.add(listener)
  listener(status)
  return () => listeners.delete(listener)
}

function setStatus(next: SyncStatus) {
  status = next
  for (const listener of listeners) listener(next)
}

export function getSyncStatus(): SyncStatus {
  return status
}

export function toSnapshot(data: AppData): { sections: Section[]; contents: Record<string, string> } {
  return { sections: data.sections, contents: data.contents }
}

export function fromSnapshot(snapshot: LibrarySnapshot, profile: Profile): AppData {
  // 服务端形状不对时（例如老版本少了 children）用 normalize 兜底，避免整页崩掉
  const normalized = normalize({ version: 1, profile, sections: snapshot.sections, contents: snapshot.contents })
  if (normalized) return normalized
  return { version: 1, profile, sections: [], contents: {} }
}

function authExpired(err: unknown): boolean {
  return err instanceof ApiError && err.status === 401
}

/** 连上后端：空库就上传本地，否则以服务端为准。返回要替换的本地数据（null = 保留本地） */
export async function initialize(local: AppData): Promise<AppData | null> {
  if (!getAccessToken()) {
    baseVersion = null
    conflictVersion = null
    setStatus('off')
    return null
  }
  setStatus('syncing')
  try {
    const snapshot = await api.getLibrary()
    baseVersion = snapshot.library_version

    const empty = (snapshot.sections?.length ?? 0) === 0 && Object.keys(snapshot.contents ?? {}).length === 0
    if (empty && local.sections.length > 0) {
      const res = await api.putLibrary({ base_version: baseVersion, ...toSnapshot(local) })
      baseVersion = res.library_version
      setStatus('synced')
      return null
    }

    setStatus('synced')
    return fromSnapshot(snapshot, local.profile)
  } catch (err) {
    setStatus(authExpired(err) ? 'off' : 'pending')
    return null
  }
}

export function schedule(data: AppData): void {
  if (status === 'off' || status === 'conflict') return
  if (timer) clearTimeout(timer)
  timer = setTimeout(() => void push(data), 2000)
}

export async function push(data: AppData): Promise<boolean> {
  if (baseVersion === null) return false
  if (timer) {
    clearTimeout(timer)
    timer = null
  }
  setStatus('syncing')
  try {
    const res = await api.putLibrary({ base_version: baseVersion, ...toSnapshot(data) })
    baseVersion = res.library_version
    conflictVersion = null
    setStatus('synced')
    return true
  } catch (err) {
    if (err instanceof ApiError && err.code === 'version_conflict') {
      const current = err.details?.library_version
      conflictVersion = typeof current === 'number' ? current : null
      setStatus('conflict')
      return false
    }
    setStatus(authExpired(err) ? 'off' : 'pending')
    return false
  }
}

/** 冲突时：拉服务端覆盖本地 */
export async function pullServer(local: AppData): Promise<AppData | null> {
  setStatus('syncing')
  try {
    const snapshot = await api.getLibrary()
    baseVersion = snapshot.library_version
    conflictVersion = null
    setStatus('synced')
    return fromSnapshot(snapshot, local.profile)
  } catch (err) {
    setStatus(authExpired(err) ? 'off' : 'pending')
    return null
  }
}

/** 冲突时：用本地覆盖服务端（先拿服务端最新版本号再写） */
export async function overwriteServer(data: AppData): Promise<boolean> {
  if (baseVersion === null) return false
  setStatus('syncing')
  try {
    if (conflictVersion !== null) {
      baseVersion = conflictVersion
    } else {
      const snapshot = await api.getLibrary()
      baseVersion = snapshot.library_version
    }
    const res = await api.putLibrary({ base_version: baseVersion, ...toSnapshot(data) })
    baseVersion = res.library_version
    conflictVersion = null
    setStatus('synced')
    return true
  } catch (err) {
    setStatus(authExpired(err) ? 'off' : 'pending')
    return false
  }
}

/** 退出登录时调用 */
export function resetSync(): void {
  baseVersion = null
  conflictVersion = null
  if (timer) {
    clearTimeout(timer)
    timer = null
  }
  setStatus('off')
}
