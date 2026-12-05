/// <reference types="vite/client" />

/** data/diagrams/index.json 里的一条记录 */
interface DiagramMeta {
  id: string
  docId: string
  title: string
  file: string
  updatedAt?: number
}

/** preload 暴露给渲染进程的桥（见 electron/preload.js） */
interface HlBridge {
  loadData: () => Promise<string | null>
  saveData: (text: string) => Promise<boolean>
  dataPath: () => Promise<string>

  minimize: () => void
  toggleMaximize: () => void
  close: () => void
  isMaximized: () => Promise<boolean>
  onMaximizedChange: (callback: (value: boolean) => void) => () => void

  openExternal: (url: string) => void
  openDataDir: () => Promise<string>

  diagramList: (docId: string) => Promise<DiagramMeta[]>
  diagramOpenExternal: (file: string) => Promise<string>
  diagramRender: (payload: { docId: string; title: string; spec: unknown }) => Promise<DiagramMeta>
  diagramSave: (id: string) => Promise<boolean>
  diagramDiscard: (id: string) => Promise<boolean>
}

interface Window {
  /** 只有 Electron 里才有；普通浏览器打开时为 undefined */
  hl?: HlBridge
}
