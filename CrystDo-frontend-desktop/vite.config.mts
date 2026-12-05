import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  // 打包后是 file:// 加载，必须用相对路径
  base: './',
  plugins: [react(), tailwindcss()],
  server: {
    // 固定 IPv4：这台机器上 localhost 会先解析到 ::1，导致 Electron 连不上
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'chrome130',
  },
})
