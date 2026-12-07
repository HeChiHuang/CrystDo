/**
 * 零依赖静态服务器：把 dist/ 跑起来，给手机访问。
 *
 *   node scripts/serve.mjs            # 0.0.0.0:4173
 *   PORT=8080 node scripts/serve.mjs
 *
 * 为什么不用 `vite preview`：Vite 6+ 会拦掉不在 allowedHosts 里的域名，
 * 通过 Cloudflare Tunnel / 反向代理访问时会直接 403。
 *
 * 行为：
 *   - 找不到的路径回退到 index.html（HashRouter 用不到，但留着不亏）
 *   - /assets/* 长缓存（文件名带 hash），index.html 和 sw.js 不缓存
 *   - .webmanifest 显式给 application/manifest+json，iOS 认这个
 */
import { createServer } from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import { extname, join, normalize, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('../dist/', import.meta.url))
const PORT = Number(process.env.PORT ?? 4173)
const HOST = process.env.HOST ?? '0.0.0.0'

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
}

/** 把 URL 路径映射到 dist 下的真实文件，挡掉 ../ 穿越 */
function resolveFile(urlPath) {
  const decoded = decodeURIComponent(urlPath.split('?')[0])
  const file = normalize(join(ROOT, decoded))
  if (!file.startsWith(ROOT.endsWith(sep) ? ROOT : ROOT + sep)) return null
  return file
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? '/', 'http://localhost')
    let file = resolveFile(url.pathname)

    let info = file ? await stat(file).catch(() => null) : null
    if (!info || info.isDirectory()) {
      file = join(ROOT, 'index.html')
      info = await stat(file)
    }

    const body = await readFile(file)
    const ext = extname(file).toLowerCase()
    res.writeHead(200, {
      'content-type': TYPES[ext] ?? 'application/octet-stream',
      'cache-control': url.pathname.startsWith('/assets/')
        ? 'public, max-age=31536000, immutable'
        : 'no-cache',
      'content-length': body.length,
    })
    res.end(body)
  } catch (err) {
    res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' })
    res.end(`server error: ${err instanceof Error ? err.message : String(err)}`)
  }
})

server.listen(PORT, HOST, () => {
  console.log(`CrystDo mobile -> http://${HOST}:${PORT}`)
  console.log('同一个 Wi-Fi 下的手机可以用本机内网 IP 打开（仅调试用，离线缓存需要 HTTPS）')
})
