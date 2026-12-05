const { contextBridge, ipcRenderer } = require('electron')

/**
 * 渲染进程只能通过这个白名单和主进程说话。
 * 没有 nodeIntegration，页面拿不到 fs / child_process。
 */
contextBridge.exposeInMainWorld('hl', {
  loadData: () => ipcRenderer.invoke('data:load'),
  saveData: (text) => ipcRenderer.invoke('data:save', text),
  dataPath: () => ipcRenderer.invoke('data:path'),

  minimize: () => ipcRenderer.send('win:minimize'),
  toggleMaximize: () => ipcRenderer.send('win:toggle-maximize'),
  close: () => ipcRenderer.send('win:close'),
  isMaximized: () => ipcRenderer.invoke('win:is-maximized'),

  onMaximizedChange: (callback) => {
    const handler = (_event, value) => callback(value)
    ipcRenderer.on('win:maximized', handler)
    return () => ipcRenderer.removeListener('win:maximized', handler)
  },

  openExternal: (url) => ipcRenderer.send('app:open-external', url),
  openDataDir: () => ipcRenderer.invoke('app:open-data-dir'),

  diagramList: (docId) => ipcRenderer.invoke('diagram:list', docId),
  diagramOpenExternal: (file) => ipcRenderer.invoke('diagram:open-external', file),
  diagramRender: (payload) => ipcRenderer.invoke('diagram:render', payload),
  diagramSave: (id) => ipcRenderer.invoke('diagram:save', id),
  diagramDiscard: (id) => ipcRenderer.invoke('diagram:discard', id),
})
