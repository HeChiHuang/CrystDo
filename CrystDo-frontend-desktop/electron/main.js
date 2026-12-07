const { app, BrowserWindow, ipcMain, shell, nativeTheme, protocol, net } = require('electron')
const path = require('node:path')
const fs = require('node:fs/promises')
const fsSync = require('node:fs')
const os = require('node:os')
const { spawn } = require('node:child_process')
const { randomUUID } = require('node:crypto')
const { pathToFileURL } = require('node:url')

// 这台机器上 Chromium sandbox 无法初始化，打包后也要显式关掉
if (process.platform === 'win32') {
  app.commandLine.appendSwitch('no-sandbox')
}

const devUrl = process.env.VITE_DEV_SERVER_URL || ''
const isDev = Boolean(devUrl)

/** 内嵌题源只认这一个域；子域留出来是给 cdn / api 用的 */
function isCodeTopUrl(url) {
  try {
    const { protocol, hostname } = new URL(url)
    return protocol === 'https:' && (hostname === 'codetop.cc' || hostname.endsWith('.codetop.cc'))
  } catch {
    return false
  }
}

/** 窗口/任务栏图标：开发时取工程里的 build/icon.ico，打包后在 resources 下 */
function appIcon() {
  const p = app.isPackaged
    ? path.join(process.resourcesPath, 'icon.ico')
    : path.join(app.getAppPath(), 'build', 'icon.ico')
  return fsSync.existsSync(p) ? p : undefined
}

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

/** archify CLI：优先用环境变量，其次用本机 DSH 里安装的那份 */
function archifyCli() {
  if (process.env.CRYSTDO_ARCHIFY_CLI) return process.env.CRYSTDO_ARCHIFY_CLI
  const candidate = path.join(
    os.homedir(),
    '.dsh',
    'profiles',
    'desktop',
    'node_modules',
    '@tt-a1i',
    'archify-dsh',
    'skills',
    'archify',
    'bin',
    'archify.mjs',
  )
  return fsSync.existsSync(candidate) ? candidate : null
}

async function readIndex() {
  const index = (await readJson(diagramsIndex())) ?? {}
  return { diagrams: Array.isArray(index.diagrams) ? index.diagrams : [] }
}

async function writeIndex(index) {
  await writeAtomic(diagramsIndex(), JSON.stringify(index, null, 2))
}

/** 清掉上次没保存的预览图（应用退出时可能留下 saved:false 的孤儿） */
async function cleanupPreviews() {
  try {
    const index = await readIndex()
    const stale = index.diagrams.filter((item) => item.saved === false)
    if (stale.length === 0) return
    index.diagrams = index.diagrams.filter((item) => item.saved !== false)
    await writeIndex(index)
    for (const item of stale) {
      if (typeof item.file === 'string' && !item.file.includes('..') && !/[\\/]/.test(item.file)) {
        await fs.rm(path.join(diagramsDir(), item.file), { force: true })
      }
    }
  } catch {
    // 清理失败不影响启动
  }
}

/** 跑一次 archify 子进程，返回 { code, stdout, stderr } */
function runNode(bin, args, env) {
  return new Promise((resolve) => {
    const child = spawn(bin, args, { cwd: diagramsDir(), windowsHide: true, env })
    let stdout = ''
    let stderr = ''
    child.stdout.on('data', (chunk) => (stdout += chunk))
    child.stderr.on('data', (chunk) => (stderr += chunk))
    child.on('error', (err) => resolve({ code: -1, stdout, stderr, error: err }))
    child.on('close', (code) => resolve({ code, stdout, stderr }))
    setTimeout(() => {
      child.kill()
      resolve({ code: -1, stdout, stderr, error: new Error('archify 超时') })
    }, 90000)
  })
}

/**
 * 先 validate 拿诊断，再 render 出 HTML。
 * 不用 finalize：它会拉起 Chrome 做视觉检查，在 Electron 子进程里 CDP 会超时。
 */
async function runArchify(cli, candidatePath, outPath) {
  const env = {
    ...process.env,
    TMP: path.join(dataDir(), 'tmp'),
    TEMP: path.join(dataDir(), 'tmp'),
  }
  let bin = process.env.CRYSTDO_NODE_BIN || 'node'

  const validate = await runNode(bin, [cli, 'validate', 'architecture', candidatePath, '--json'], env)
  if (validate.code === -1 && validate.error?.code === 'ENOENT') {
    // 打包环境里没有系统 node，用 Electron 自带的 Node 运行时
    bin = process.execPath
    return runArchifyWithBin(cli, candidatePath, outPath, bin, { ...env, ELECTRON_RUN_AS_NODE: '1' })
  }
  return finishWithValidate(cli, candidatePath, outPath, bin, env, validate)
}

async function runArchifyWithBin(cli, candidatePath, outPath, bin, env) {
  const validate = await runNode(bin, [cli, 'validate', 'architecture', candidatePath, '--json'], env)
  return finishWithValidate(cli, candidatePath, outPath, bin, env, validate)
}

async function finishWithValidate(cli, candidatePath, outPath, bin, env, validate) {
  if (validate.code !== 0) {
    let message = (validate.stderr || validate.stdout).slice(0, 400) || 'archify 校验失败'
    try {
      const parsed = JSON.parse(validate.stdout)
      const diag = parsed.diagnostics?.[0]
      const reason = diag?.evidence?.reason ? `（${diag.evidence.reason}）` : ''
      if (diag?.message) message = `${diag.message}${reason}`
    } catch {
      // 保留原始输出
    }
    return { ok: false, message }
  }

  const render = await runNode(bin, [cli, 'render', 'architecture', candidatePath, outPath, '--quality', 'standard'], env)
  if (render.code !== 0) {
    return { ok: false, message: (render.stderr || render.stdout).slice(0, 400) || 'archify 渲染失败' }
  }
  return { ok: true }
}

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
    icon: appIcon(),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      // CodeTop 页要内嵌原站；权限面在下面的 will-attach-webview 里再收一次
      webviewTag: true,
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

  // 内嵌页是第三方内容：不给 preload、不给 Node，也只允许停在自己的域名上。
  // 挡不住的话，一个被投毒的页面就能拿着 preload 的桥接去读本地数据。
  mainWindow.webContents.on('will-attach-webview', (event, webPreferences, params) => {
    delete webPreferences.preload
    webPreferences.nodeIntegration = false
    webPreferences.contextIsolation = true
    webPreferences.sandbox = true
    if (params.src && !isCodeTopUrl(params.src)) event.preventDefault()
  })

  mainWindow.webContents.on('did-attach-webview', (_event, guest) => {
    // 题面里点「去 LeetCode」不在内嵌页里漂走，交给系统浏览器
    guest.setWindowOpenHandler(({ url }) => {
      if (/^https?:\/\//i.test(url)) shell.openExternal(url)
      return { action: 'deny' }
    })
    guest.on('will-navigate', (event, url) => {
      if (!isCodeTopUrl(url)) {
        event.preventDefault()
        if (/^https?:\/\//i.test(url)) shell.openExternal(url)
      }
    })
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
  const index = await readIndex()
  return index.diagrams.filter((item) => item && item.docId === docId && item.saved !== false)
})

ipcMain.handle('diagram:open-external', async (_event, file) => {
  if (typeof file !== 'string' || !file || file.includes('..') || /[\\/]/.test(file)) return 'invalid'
  return shell.openPath(path.join(diagramsDir(), file))
})

/** 把模型产出的 candidate JSON 交给 archify 渲染成 HTML，并登记到 index.json */
ipcMain.handle('diagram:render', async (_event, payload) => {
  const { docId, title, spec } = payload ?? {}
  if (typeof docId !== 'string' || !docId || !spec) throw new Error('缺少 docId 或 spec')

  const cli = archifyCli()
  if (!cli) throw new Error('找不到 archify CLI，请设置环境变量 CRYSTDO_ARCHIFY_CLI')

  await fs.mkdir(diagramsDir(), { recursive: true })
  await fs.mkdir(path.join(dataDir(), 'tmp'), { recursive: true })
  const id = `dg_${randomUUID().slice(0, 8)}`
  const file = `diagram-${docId}-${Date.now()}.html`
  const candidatePath = path.join(diagramsDir(), `${id}.candidate.json`)

  await fs.writeFile(candidatePath, JSON.stringify(spec, null, 2), 'utf8')
  try {
    const result = await runArchify(cli, candidatePath, path.join(diagramsDir(), file))
    if (!result.ok) throw new Error(result.message)
  } finally {
    await fs.rm(candidatePath, { force: true })
  }

  const index = await readIndex()
  index.diagrams.push({ id, docId, title: title || '架构图', file, spec, saved: false, updatedAt: Date.now() })
  await writeIndex(index)
  return { id, docId, title: title || '架构图', file, saved: false }
})

ipcMain.handle('diagram:save', async (_event, id) => {
  const index = await readIndex()
  const entry = index.diagrams.find((item) => item.id === id)
  if (!entry) throw new Error('图不存在')
  entry.saved = true
  await writeIndex(index)
  return true
})

ipcMain.handle('diagram:discard', async (_event, id) => {
  const index = await readIndex()
  const entry = index.diagrams.find((item) => item.id === id)
  if (!entry) return true
  index.diagrams = index.diagrams.filter((item) => item.id !== id)
  await writeIndex(index)
  if (typeof entry.file === 'string' && !entry.file.includes('..') && !/[\\/]/.test(entry.file)) {
    await fs.rm(path.join(diagramsDir(), entry.file), { force: true })
  }
  return true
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
      void cleanupPreviews()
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
