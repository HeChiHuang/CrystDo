import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import './index.css'
import { applyTheme, getStoredTheme } from './lib/theme'

// 保证 <html class> 与存储的偏好一致（index.html 里已做首帧处理，这里再兜一次）
// 另外支持 ?theme=light / ?theme=dark 临时覆盖，方便分享链接时指定主题
const urlTheme = new URLSearchParams(window.location.search).get('theme')
applyTheme(urlTheme === 'light' || urlTheme === 'dark' ? urlTheme : getStoredTheme())

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
