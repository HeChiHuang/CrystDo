/** 阅读进度：未读 / 在读 / 已掌握 */
export type Progress = 'unread' | 'reading' | 'mastered'

/** 文档节点（树的叶子） */
export interface DocNode {
  id: string
  type: 'doc'
  title: string
  tags: string[]
  progress: Progress
  createdAt: number
  updatedAt: number
}

/** 目录节点（树的分支，可无限嵌套） */
export interface FolderNode {
  id: string
  type: 'folder'
  title: string
  children: TreeNode[]
}

export type TreeNode = DocNode | FolderNode

/** 左侧分区 */
export interface Section {
  id: string
  title: string
  icon: string
  children: TreeNode[]
}

export interface Profile {
  name: string
  handle: string
  bio: string
  /** 头像图片地址；留空则用名字首字生成渐变头像 */
  avatar: string
}

/** 整个应用的状态就是这个对象，localStorage 里存的就是它的 JSON */
export interface AppData {
  version: 1
  profile: Profile
  sections: Section[]
  /** docId -> markdown 正文。单独存，改正文不动树 */
  contents: Record<string, string>
}

export const PROGRESS_META: Record<Progress, { label: string; short: string; tone: string }> = {
  unread: { label: '未读', short: '未读', tone: 'muted' },
  reading: { label: '在读', short: '在读', tone: 'warn' },
  mastered: { label: '已掌握', short: '掌握', tone: 'ok' },
}
