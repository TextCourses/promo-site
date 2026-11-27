import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const SEO = JSON.parse(fs.readFileSync(path.resolve(__dirname, 'src/data/seo.json'), 'utf8'))
const CANONICAL = (SEO.canonical_url || '').replace(/\/+$/, '')

const PRIVACY_TITLE = 'Политика конфиденциальности — TextCourses'
const PRIVACY_DESCRIPTION =
  'Политика обработки персональных данных TextCourses: какие данные собираются, цели обработки, сроки хранения и права субъекта по 152-ФЗ.'

// Метаданные из src/data/seo.json: описание, robots, canonical, Open Graph,
// Twitter Card и JSON-LD. Заголовок страницы берётся из index.html — og:title
// дублирует его, чтобы сниппет и вкладка совпадали.
function seoPlugin() {
  return {
    name: 'seo-tags',
    // Только сборка: в dev локальные QA-прогоны не должны видеть прод-canonical.
    apply: 'build',
    transformIndexHtml(html) {
      const tags = []
      const pageTitle = /<title>([^<]*)<\/title>/.exec(html)?.[1] || SEO.title
      const hasImage = Boolean(SEO.og_image_url)

      if (SEO.description) {
        tags.push({ tag: 'meta', attrs: { name: 'description', content: SEO.description }, injectTo: 'head' })
      }
      if (SEO.robots) {
        tags.push({ tag: 'meta', attrs: { name: 'robots', content: SEO.robots }, injectTo: 'head' })
      }
      if (CANONICAL) {
        tags.push({ tag: 'link', attrs: { rel: 'canonical', href: CANONICAL }, injectTo: 'head' })
      }

      const og = [
        ['og:type', 'website'],
        ['og:site_name', SEO.site_name],
        ['og:locale', SEO.og_locale],
        ['og:title', pageTitle],
        ['og:description', SEO.og_description || SEO.description],
        ['og:url', CANONICAL],
      ]
      for (const [property, content] of og) {
        if (content) tags.push({ tag: 'meta', attrs: { property, content }, injectTo: 'head' })
      }

      // Без картинки og:image не отдаём, а Twitter-карточку понижаем до summary:
      // summary_large_image без изображения даёт битое превью.
      if (hasImage) {
        tags.push({ tag: 'meta', attrs: { property: 'og:image', content: SEO.og_image_url }, injectTo: 'head' })
        if (SEO.og_image_alt) {
          tags.push({ tag: 'meta', attrs: { property: 'og:image:alt', content: SEO.og_image_alt }, injectTo: 'head' })
        }
        if (SEO.og_image_width) {
          tags.push({ tag: 'meta', attrs: { property: 'og:image:width', content: String(SEO.og_image_width) }, injectTo: 'head' })
        }
        if (SEO.og_image_height) {
          tags.push({ tag: 'meta', attrs: { property: 'og:image:height', content: String(SEO.og_image_height) }, injectTo: 'head' })
        }
        tags.push({ tag: 'meta', attrs: { name: 'twitter:image', content: SEO.og_image_url }, injectTo: 'head' })
      }
      if (SEO.twitter_card) {
        tags.push({
          tag: 'meta',
          attrs: { name: 'twitter:card', content: hasImage ? SEO.twitter_card : 'summary' },
          injectTo: 'head',
        })
      }

      if (Array.isArray(SEO.json_ld) && SEO.json_ld.length > 0) {
        // В @graph узлы не должны повторять @context.
        const graph = SEO.json_ld.map(node => {
          const { '@context': _context, ...rest } = node
          return rest
        })
        const json = JSON.stringify({ '@context': 'https://schema.org', '@graph': graph })
        tags.push({
          tag: 'script',
          attrs: { type: 'application/ld+json' },
          // '<' экранируем, чтобы данные не могли закрыть тег script.
          children: json.replace(/</g, '\\u003c'),
          injectTo: 'head',
        })
      }

      return { html, tags }
    },
  }
}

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

      const source = fs.readFileSync(indexFile, 'utf8')
      const landingTitle = /<title>([^<]*)<\/title>/.exec(source)?.[1] || ''
      const landingDescription = SEO.description || ''

      // Копия не должна выглядеть как лендинг: свой title, своё описание,
      // без разметки Service, с canonical и og:url на /privacy/.
      let html = source.replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/, '')
      if (landingTitle) html = html.replaceAll(landingTitle, PRIVACY_TITLE)
      if (landingDescription) html = html.replaceAll(landingDescription, PRIVACY_DESCRIPTION)
      if (CANONICAL) html = html.replaceAll(CANONICAL, `${CANONICAL}/privacy/`)

      fs.writeFileSync(path.join(privacyDir, 'index.html'), html)
    },
  }
}

export default defineConfig(({ command }) => ({
  base: '/',   // ← Вернули корень для работы на кастомном домене
  // Режим публикации MediaSlot: в сборке вырезает служебные заглушки
  // редактора, в dev оставляет их — по ним видно незаполненные слоты.
  define: {
    __SG_PUBLISH_BUILD__: JSON.stringify(command === 'build'),
  },
  plugins: [react(), seoPlugin(), privacyEntryPlugin()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
}))
