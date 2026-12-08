/*
 * CrystDo 手机端 Service Worker。
 *
 * 目标只有一个：装到主屏之后，没网也能打开、能读写本地数据。
 * 策略：
 *   - 导航请求（打开页面）→ 先走网络，失败回退到缓存的 index.html
 *   - 同源静态资源（带 hash 的 js/css/图标）→ 缓存优先，命中就直接用
 *   - 其他（跨域）→ 不拦
 *
 * 这个文件可能被放在根路径（隧道 / Tailscale），也可能在子路径
 * （GitHub Pages 的 /CrystDo/），所以缓存键一律从自己的 URL 推出来，不写死。
 *
 * 改了构建产物之后要把 CACHE 版本号 +1，否则会一直用旧的 index.html。
 */
const CACHE = 'crystdo-shell-v1'

const BASE = new URL('./', self.location.href)
const INDEX = new URL('index.html', BASE).href

const SHELL = [
  BASE.href,
  INDEX,
  new URL('manifest.webmanifest', BASE).href,
  new URL('icons/icon-192.png', BASE).href,
  new URL('icons/icon-512.png', BASE).href,
  new URL('icons/apple-touch-icon.png', BASE).href,
]

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting())
      .catch(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET') return

  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return

  // 页面导航：网络优先，断网回退到缓存的 index.html
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone()
          void caches.open(CACHE).then((cache) => cache.put(INDEX, copy))
          return response
        })
        .catch(() => caches.match(INDEX).then((hit) => hit ?? caches.match(BASE.href))),
    )
    return
  }

  // 静态资源：缓存优先
  event.respondWith(
    caches.match(request).then((hit) => {
      if (hit) return hit
      return fetch(request).then((response) => {
        if (response.ok && response.type === 'basic') {
          const copy = response.clone()
          void caches.open(CACHE).then((cache) => cache.put(request, copy))
        }
        return response
      })
    }),
  )
})
