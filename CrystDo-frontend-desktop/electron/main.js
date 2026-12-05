const { app, BrowserWindow, ipcMain, shell, nativeTheme, protocol, net } = require('electron')
const path = require('node:path')
const fs = require('node:fs/promises')
const { pathToFileURL } = require('node:url')

const devUrl = process.env.VITE_DEV_SERVER_URL || ''
const isDev = Boolean(devUrl)

/** 数据目录：开发时在工程旁边（C:\CrystDo\data），打包后在 userData 下 */
function dataDir() {
  return app.isPackaged
    ? path.join(app.getPath('userData'), 'data')
    : path.join(app.getAppPath(), '..', 'data')
}

const dataFile = () => path.join(dataDir(), 'library.json')
const boundsFile = () => path.join(dataDir(), 'window.json')
const diagramsDir = () => path.join(dataDir(), 'diagrams')
const diagramsIndex = () => path.join(diagramsDir(), 'index.json')

// 给沙箱 iframe 用的只读协议：只能读 data/diagrams 下的文件。
// 必须在 app ready 之前注册。
protocol.registerSchemesAsPrivileged([
  { scheme: 'crystdo-diagram', privileges: { standard: true, secure: true, supportFetchAPI: true } },
])

let mainWindow = null

async function readJson(file) {
  try {
    return JSON.parse(await fs.readFile(file, 'utf8'))
  } catch {
    return null
  }
}

/** 先写临时文件再改名，避免写一半崩溃把数据写坏 */
async function writeAtomic(file, text) {
  await fs.mkdir(path.dirname(file), { recursive: true })
  const tmp = `${file}.tmp`
  await fs.writeFile(tmp, text, 'utf8')
  await fs.rename(tmp, file)
}

/** 开发模式下窗口连不上 Vite 时，显示中文说明而不是浏览器的「拒绝连接」 */
function devErrorPage(url) {
  const html = `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><title>CrystDo</title>
<style>
  body{margin:0;height:100vh;display:flex;align-items:center;justify-content:center;
       background:#17181c;color:#e7e8ea;font:14px/1.7 "Segoe UI","Microsoft YaHei UI",sans-serif}
  .box{max-width:520px;padding:28px 32px;border:1px solid #2a2b31;border-radius:10px;background:#1c1d22}
  h1{margin:0 0 10px;font-size:16px;font-weight:600}
  p,li{color:#b9bcc4}
  ul{margin:10px 0;padding-left:20px}
  code{background:#232429;border:1px solid #2a2b31;border-radius:4px;padding:1px 5px;font-size:12px}
  button{margin-top:14px;height:28px;padding:0 12px;border:0;border-radius:6px;
         background:#4d6bfe;color:#fff;font-size:12px;cursor:pointer}
</style></head>
<body><div class="box">
  <h1>连不上开发服务器</h1>
  <p>窗口需要从 <code>${url}</code> 加载页面，但那个地址没有响应。</p>
  <ul>
    <li>启动用的那个黑窗口是不是被关掉了？<b>关掉终端会把 Vite 一起杀掉。</b></li>
    <li>5173 端口可能被别的程序占用了。</li>
  </ul>
  <p>回到终端重新执行 <code>npm run dev</code>，然后点下面这个按钮。</p>
  <button onclick="location.reload()">重试</button>
</div></body></html>`
  return 'data:text/html;charset=utf-8,' + encodeURIComponent(html)
}

/**
 * 开发模式下反复重试加载，给 Vite 一点启动时间；
 * 全部失败才显示说明页。
 */
async function loadDevWithRetry(win, url, attempts = 40, delay = 250) {
  for (let i = 0; i < attempts; i++) {
    try {
      await win.loadURL(url)
      return true
    } catch {
      await new Promise((resolve) => setTimeout(resolve, delay))
    }
  }
  return false
}

async function createWindow() {
  const saved = await readJson(boundsFile())
  console.log('[hl] creating window...', saved ? `saved ${saved.width}x${saved.height}` : 'default size')

  mainWindow = new BrowserWindow({
    width: saved?.width ?? 1280,
    height: saved?.height ?? 820,
    x: saved?.x,
    y: saved?.y,
    minWidth: 960,
    minHeight: 620,
    // 直接显示：不依赖 ready-to-show，否则加载异常时窗口会一直藏着，
    // 用户只会看到「什么都没弹出来」。backgroundColor 已经把白闪压掉了。
    show: true,
    frame: false, // 自绘标题栏
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#17181c' : '#f7f7f8',
    title: 'CrystDo',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  })

  mainWindow.webContents.on('did-fail-load', (_e, code, desc, url) => {
    console.error(`[hl] did-fail-load ${code} ${desc} ${url}`)
  })
  mainWindow.webContents.on('render-process-gone', (_e, details) => {
    console.error('[hl] render-process-gone:', details)
  })
  mainWindow.webContents.on('console-message', (_e, level, message) => {
    if (level >= 2) console.error('[renderer]', message)
  })

  // 最大化状态同步给渲染进程，标题栏按钮才能画对
  mainWindow.on('maximize', () => mainWindow.webContents.send('win:maximized', true))
  mainWindow.on('unmaximize', () => mainWindow.webContents.send('win:maximized', false))

  mainWindow.on('close', async () => {
    if (!mainWindow) return
    const bounds = mainWindow.getNormalBounds()
    try {
      await writeAtomic(boundsFile(), JSON.stringify(bounds))
    } catch {
      /* 忽略：记不住窗口大小不影响使用 */
    }
  })

  mainWindow.on('closed', () => {
    mainWindow = null
  })

  // 站内链接不允许把应用导航走，外部链接交给系统浏览器
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url)
    return { action: 'deny' }
  })

  if (isDev) {
    console.log('[hl] loading dev server:', devUrl)
    const ok = await loadDevWithRetry(mainWindow, devUrl)
    if (ok) {
      console.log('[hl] page loaded')
    } else {
      console.error('[hl] dev server unreachable, showing notice page')
      await mainWindow.loadURL(devErrorPage(devUrl))
    }
    mainWindow.webContents.on('before-input-event', (_event, input) => {
      if (input.type === 'keyDown' && input.key === 'F12') mainWindow.webContents.toggleDevTools()
    })
  } else {
    console.log('[hl] loading dist/index.html')
    await mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'))
    console.log('[hl] page loaded')
  }
}

/* ---------------- IPC ---------------- */

ipcMain.handle('data:load', async () => {
  try {
    return await fs.readFile(dataFile(), 'utf8')
  } catch (err) {
    if (err.code === 'ENOENT') return null
    throw err
  }
})

ipcMain.handle('data:save', async (_event, text) => {
  if (typeof text !== 'string' || text.length > 64 * 1024 * 1024) return false
  await writeAtomic(dataFile(), text)
  return true
})

ipcMain.handle('data:path', () => dataDir())

ipcMain.on('win:minimize', () => mainWindow?.minimize())
ipcMain.on('win:toggle-maximize', () => {
  if (!mainWindow) return
  if (mainWindow.isMaximized()) mainWindow.unmaximize()
  else mainWindow.maximize()
})
ipcMain.on('win:close', () => mainWindow?.close())
ipcMain.handle('win:is-maximized', () => mainWindow?.isMaximized() ?? false)

ipcMain.on('app:open-external', (_event, url) => {
  if (typeof url === 'string' && /^https?:\/\//i.test(url)) shell.openExternal(url)
})

ipcMain.handle('app:open-data-dir', async () => {
  await fs.mkdir(dataDir(), { recursive: true })
  return shell.openPath(dataDir())
})

/* ---------------- 架构图 ---------------- */

ipcMain.handle('diagram:list', async (_event, docId) => {
  if (typeof docId !== 'string' || !docId) return []
  const index = (await readJson(diagramsIndex())) ?? { diagrams: [] }
  const entries = Array.isArray(index.diagrams) ? index.diagrams : []
  return entries.filter((item) => item && item.docId === docId)
})

ipcMain.handle('diagram:open-external', async (_event, file) => {
  if (typeof file !== 'string' || !file || file.includes('..') || /[\\/]/.test(file)) return 'invalid'
  return shell.openPath(path.join(diagramsDir(), file))
})

/* ---------------- 生命周期 ---------------- */

console.log(
  `[hl] main process started | Electron ${process.versions.electron} | Node ${process.versions.node} | ${isDev ? 'dev' : 'prod'}`,
)

if (!app.requestSingleInstanceLock()) {
  console.log('[hl] another instance is running (or a stale lock); quitting this one')
  console.log(`[hl] userData = ${app.getPath('userData')}`)
  app.quit()
} else {
  app.on('second-instance', () => {
    console.log('[hl] second instance detected, focusing existing window')
    if (!mainWindow) return
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.focus()
  })

  app
    .whenReady()
    .then(async () => {
      console.log('[hl] app ready')

      // archify 产出的 HTML 通过这个协议加载，iframe 用 sandbox="allow-scripts" 隔离
      protocol.handle('crystdo-diagram', async (request) => {
        try {
          const name = decodeURIComponent(new URL(request.url).pathname.replace(/^\/+/, ''))
          if (!name || name.includes('..') || /[\\/]/.test(name)) {
            return new Response('forbidden', { status: 403 })
          }
          return await net.fetch(pathToFileURL(path.join(diagramsDir(), name)).toString())
        } catch (err) {
          console.error('[hl] diagram protocol failed:', err)
          return new Response('not found', { status: 404 })
        }
      })

      app.setAppUserModelId('com.crystdo.desktop')
      await createWindow()

      app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0) createWindow()
      })
    })
    .catch((err) => {
      console.error('[hl] startup failed:', err)
    })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })
}
