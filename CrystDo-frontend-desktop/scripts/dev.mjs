import { createServer } from 'vite'
import { electronBinary, cleanEnv, launchElectron } from './launch.mjs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const rootDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')

// 1. 先起 Vite（渲染进程，带热更新）
const PORT = 5173
const server = await createServer({ server: { host: '127.0.0.1', port: PORT, strictPort: true } })
await server.listen()

// 固定用 127.0.0.1，不要用 localhost：
// Windows 上 localhost 会先解析成 ::1，而 Vite 只监听 IPv4，Electron 就会「拒绝连接」
const url = `http://127.0.0.1:${PORT}/`
console.log(`\n  Dev server: ${url}\n`)

// 额外参数放最前面，Chromium 才会当成开关解析：npm run dev -- --disable-gpu
const extra = process.argv.slice(2)

// 开发用的 Electron profile 放在项目里（.electron-profile，已 gitignore）。
// 放到 %APPDATA% 时，本机上 Electron 44.7 会因为读写 profile 目录直接 0xC0000005 崩溃。
const profile = `--user-data-dir=${path.join(rootDir, '.electron-profile')}`

// 2. 再用这个地址启动 Electron（主进程）
launchElectron(electronBinary(), [...extra, profile, '.'], cleanEnv({ VITE_DEV_SERVER_URL: url }), async (code) => {
  await server.close()
  process.exit(code)
})
