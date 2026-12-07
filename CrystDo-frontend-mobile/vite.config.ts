import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // host: true 让手机能通过局域网 IP 访问，方便真机联调
  server: { host: true, port: 5184, strictPort: false },
  preview: { host: true, port: 4173 },
})
