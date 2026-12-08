import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

/**
 * base 默认 '/'（隧道 / Tailscale / 本机都跑在根路径）。
 * 部署到 GitHub Pages 这种子路径站点时，用它覆盖：
 *
 *   PowerShell:  $env:VITE_BASE='/CrystDo/'; npm run build
 *   bash:        VITE_BASE=/CrystDo/ npm run build
 */
export default defineConfig({
  base: process.env.VITE_BASE ?? '/',
  plugins: [react(), tailwindcss()],
  // host: true 让手机能通过局域网 IP 访问，方便真机联调
  server: { host: true, port: 5184, strictPort: false },
  preview: { host: true, port: 4173 },
})
