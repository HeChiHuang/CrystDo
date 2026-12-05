import { electronBinary, cleanEnv, launchElectron } from './launch.mjs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const rootDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')

/**
 * 直接跑已构建好的 dist/（不需要 Vite，也不会占任何端口）。
 * 这是「它到底是不是一个真正的桌面应用」最直接的验证方式。
 *
 * 额外参数：npm run start -- --disable-gpu
 */
const extra = process.argv.slice(2)

// 与 dev 一致：profile 放项目里，避开本机 %APPDATA% 上的崩溃问题
const profile = `--user-data-dir=${path.join(rootDir, '.electron-profile')}`

launchElectron(electronBinary(), [...extra, profile, '.'], cleanEnv(), (code) => {
  process.exit(code)
})
