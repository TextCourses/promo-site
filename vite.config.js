import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

// /privacy в SPA живёт на клиентском роутере, но GitHub Pages на прямой
// запрос отдаёт 404.html. Копируем index.html в dist/privacy/index.html:
// так страница политики открывается по своему адресу с кодом 200, а
// приложение подхватывает маршрут из location.pathname.
function privacyEntryPlugin() {
  let outDir = 'dist'
  return {
    name: 'privacy-entry',
    apply: 'build',
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir)
    },
    closeBundle() {
      const indexFile = path.join(outDir, 'index.html')
      if (!fs.existsSync(indexFile)) return
      const privacyDir = path.join(outDir, 'privacy')
      fs.mkdirSync(privacyDir, { recursive: true })
      fs.copyFileSync(indexFile, path.join(privacyDir, 'index.html'))
    },
  }
}

export default defineConfig({
  base: '/',   // ← Вернули корень для работы на кастомном домене
  plugins: [react(), privacyEntryPlugin()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
})
