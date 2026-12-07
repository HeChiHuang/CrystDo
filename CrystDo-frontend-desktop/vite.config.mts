import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const pkg = (path: string) => fileURLToPath(new URL(`../third_party/CanvasEditor/packages/${path}`, import.meta.url))
const dep = (path: string) => fileURLToPath(new URL(`./node_modules/${path}`, import.meta.url))

export default defineConfig({
  // 打包后是 file:// 加载，必须用相对路径
  base: './',
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: [
      { find: /^sketching-core$/, replacement: pkg('core/src/index.ts') },
      { find: /^sketching-delta$/, replacement: pkg('delta/src/index.ts') },
      { find: /^sketching-plugin$/, replacement: pkg('plugin/src/index.ts') },
      { find: /^sketching-utils$/, replacement: pkg('utils/src/index.ts') },
      { find: /^sketching-core\/(.*)$/, replacement: `${pkg('core')}/$1` },
      { find: /^sketching-delta\/(.*)$/, replacement: `${pkg('delta')}/$1` },
      { find: /^sketching-plugin\/(.*)$/, replacement: `${pkg('plugin')}/$1` },
      { find: /^sketching-utils\/(.*)$/, replacement: `${pkg('utils')}/$1` },
      { find: /^resize-observer-polyfill$/, replacement: dep('resize-observer-polyfill/dist/ResizeObserver.es.js') },
      { find: /^laser-utils$/, replacement: dep('laser-utils/dist/es/index.js') },
      { find: /^lodash-es\/(.*)$/, replacement: `${dep('lodash-es')}/$1.js` },
    ],
  },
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
