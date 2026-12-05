import { spawn, spawnSync } from 'node:child_process'
import { existsSync, readdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const rootDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')

/** 手动下载的官方包解压到这里（优先使用） */
export const VENDOR_DIR = path.join(rootDir, 'vendor', 'electron')

/** vendor/electron/ 或 vendor/electron/<任意子目录>/ 下的 electron.exe */
function findVendorElectron() {
  if (!existsSync(VENDOR_DIR)) return null

  const direct = path.join(VENDOR_DIR, 'electron.exe')
  if (existsSync(direct)) return direct

  for (const entry of readdirSync(VENDOR_DIR, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue
    const candidate = path.join(VENDOR_DIR, entry.name, 'electron.exe')
    if (existsSync(candidate)) return candidate
  }
  return null
}

/**
 * 找 electron.exe：先看 vendor/electron（官方包手动下载），
 * 再退回 npm 装的 node_modules/electron。都没有就返回 null。
 */
export function electronBinary() {
  const vendor = findVendorElectron()
  if (vendor) return vendor

  try {
    return require('electron')
  } catch {
    return null
  }
}

export const MISSING_ELECTRON_HINT = `
  [launch] 没找到 electron.exe。
  [launch] 请从官网下载后解压到：${VENDOR_DIR}
  [launch] 下载页：https://releases.electronjs.org/
  [launch] 文件形如：electron-v44.7.0-win32-x64.zip（解压后应能直接看到 electron.exe）
`

/** 复制一份环境变量，并清掉会让 electron 退化成纯 Node 的那个开关 */
export function cleanEnv(extra = {}) {
  const env = { ...process.env, ...extra }
  delete env.ELECTRON_RUN_AS_NODE
  return env
}

const quiet = { env: cleanEnv(), stdio: 'ignore', timeout: 15000, windowsHide: true }

/**
 * 探测 Chromium 沙箱能否初始化。
 *
 * 这台机器（Windows 11 25H2 / build 26200）上不关沙箱 Electron 起不来，
 * 只有 --no-sandbox 能过。豆包、哔哩哔哩、抖音的 Windows 客户端同样如此。
 */
export function sandboxFlags(binary) {
  if (spawnSync(binary, ['--version'], quiet).status === 0) return []

  if (spawnSync(binary, ['--no-sandbox', '--version'], quiet).status === 0) {
    console.warn(
      '\n  [launch] Chromium sandbox cannot initialize on this machine.' +
        '\n  [launch] Falling back to --no-sandbox (renderer sandbox disabled).\n',
    )
    return ['--no-sandbox']
  }

  return []
}

/** 第一段仍然秒崩时用的兜底参数：关 GPU、关崩溃上报 */
const SAFE_MODE = ['--no-sandbox', '--disable-gpu', '--disable-crash-reporter']

/**
 * 启动 Electron，失败时自动降级重试一次。
 */
export function launchElectron(binary, appArgs, env, onClose) {
  if (!binary) {
    console.error(MISSING_ELECTRON_HINT)
    onClose?.(1)
    return
  }

  const baseFlags = sandboxFlags(binary)
  const attempts = [baseFlags, SAFE_MODE]

  let index = 0

  const run = () => {
    const flags = attempts[index]
    const args = [...flags, ...appArgs]
    const startedAt = Date.now()

    console.log(`  [launch] attempt ${index + 1}/${attempts.length}: ${args.join(' ')}\n`)

    const child = spawn(binary, args, { stdio: 'inherit', env })

    child.on('error', (err) => {
      console.error('\n  [launch] failed to start Electron:', err.message)
      console.error('  [launch] binary:', binary)
      onClose?.(1)
    })

    child.on('close', (code) => {
      const lived = Date.now() - startedAt
      const crashedEarly = code !== 0 && code !== null && lived < 15000

      if (crashedEarly && index + 1 < attempts.length) {
        console.warn(
          `\n  [launch] Electron exited early (code=${code}, ${lived}ms).` +
            '\n  [launch] Retrying in safe mode: --disable-gpu --disable-crash-reporter\n',
        )
        index += 1
        run()
        return
      }

      console.log(`\n  [launch] Electron exited. code=${code}\n`)
      if (crashedEarly) {
        console.error(
          '  [launch] Both normal and safe mode exited right after start.' +
            '\n  [launch] Send all output above back.\n',
        )
      }
      onClose?.(code ?? 0)
    })
  }

  run()
}
