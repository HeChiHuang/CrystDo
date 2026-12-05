import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, writeFileSync, rmSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { electronBinary, cleanEnv } from './launch.mjs'

/**
 * 环境自检：一条命令把启动需要的前提全查一遍。
 * 出问题时把这段输出整段发回来就行。
 */
const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.join(here, '..')

const rows = []
const add = (label, value) => rows.push([label, String(value)])

const bin = electronBinary()

add('node', process.version)
add('platform', `${process.platform} ${process.arch}`)
add('electron binary', bin ?? '(未安装)')
add('binary exists', bin ? existsSync(bin) : false)
add('dist/index.html', existsSync(path.join(root, 'dist', 'index.html')))

if (bin && existsSync(bin)) {
  const probe = (args) => {
    const result = spawnSync(bin, args, { env: cleanEnv(), stdio: 'ignore', timeout: 25000 })
    if (result.error) return `error: ${result.error.message}`
    return `exit=${result.status}`
  }
  add('electron --version', probe(['--version']))
  add('electron --no-sandbox --version', probe(['--no-sandbox', '--version']))
}

// 数据目录可写性
const dataDir = path.join(root, '..', 'data')
let dataWritable = 'unknown'
try {
  mkdirSync(dataDir, { recursive: true })
  const probeFile = path.join(dataDir, '.write-probe')
  writeFileSync(probeFile, 'ok')
  rmSync(probeFile, { force: true })
  dataWritable = 'yes'
} catch (err) {
  dataWritable = `no (${err.code ?? err.message})`
}
add('data dir', dataDir)
add('data dir writable', dataWritable)

// 现有数据
if (existsSync(path.join(dataDir, 'library.json'))) {
  const size = readdirSync(dataDir).length
  add('library.json', `exists (${size} files in data dir)`)
} else {
  add('library.json', 'not created yet')
}

const width = Math.max(...rows.map(([label]) => label.length))
console.log('\n  CrystDo · environment check\n')
for (const [label, value] of rows) {
  console.log(`  ${label.padEnd(width + 2)} ${value}`)
}

const byLabel = Object.fromEntries(rows)
const plain = byLabel['electron --version'] ?? ''
const noSandbox = byLabel['electron --no-sandbox --version'] ?? ''

console.log('\n  verdict:')
if (!bin) {
  console.log('    Electron 还没装。')
  console.log('    从 https://releases.electronjs.org/ 下载 electron-v44.7.0-win32-x64.zip')
  console.log(`    解压到：${path.join(root, 'vendor', 'electron')}`)
  console.log('    解压后该目录下应直接能看到 electron.exe。')
} else if (plain === 'exit=0') {
  console.log('    Electron starts normally. If no window appears, run: npm run start')
} else if (noSandbox === 'exit=0') {
  console.log('    Chromium sandbox cannot initialize on this machine;')
  console.log('    the launcher will add --no-sandbox automatically. Run: npm run dev')
} else {
  console.log('    Electron cannot start at all, even with --no-sandbox.')
  console.log('    Likely antivirus blocking it, or the binary is damaged.')
  console.log(`    Re-extract the official zip into: ${path.join(root, 'vendor', 'electron')}`)
}
console.log('')
