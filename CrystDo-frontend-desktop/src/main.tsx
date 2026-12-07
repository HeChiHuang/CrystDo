import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import './index.css'
import { applyTheme, getStoredTheme } from './lib/theme'

applyTheme(getStoredTheme())

// 打包后按需加载的 chunk 若因重新构建而缺失，直接刷新一次拿新的 index
window.addEventListener('unhandledrejection', (event) => {
  const message = String((event.reason as Error)?.message ?? '')
  if (message.includes('Failed to fetch dynamically imported module')) {
    window.location.reload()
  }
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
