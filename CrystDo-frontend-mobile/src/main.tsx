import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import './index.css'
import { applyTheme, getStoredTheme } from './lib/theme'

// 保证 <html class> 与存储的偏好一致（index.html 里已做首帧处理，这里再兜一次）
// 另外支持 ?theme=light / ?theme=dark 临时覆盖，方便分享链接时指定主题
const urlTheme = new URLSearchParams(window.location.search).get('theme')
applyTheme(urlTheme === 'light' || urlTheme === 'dark' ? urlTheme : getStoredTheme())

// 只在生产构建里注册 Service Worker：
// 开发时注册会把旧页面缓存住，改代码看不到效果。
// 路径跟着 BASE_URL 走，根路径和 /CrystDo/ 子路径都能用。
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch((err) => {
      console.warn('[crystdo] Service Worker 注册失败，离线缓存不可用', err)
    })
  })
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
