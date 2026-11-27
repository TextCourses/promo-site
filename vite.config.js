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

const OG_IMAGE = String(SEO.og_image_url || '').trim()

// og:image требует абсолютный URL, а в seo.json допустим относительный путь.
// new URL сам нормализует protocol-relative (//cdn/...) и кодирует пробелы.
function absoluteUrl(value) {
  if (!value) return ''
  try {
    return new URL(value, `${CANONICAL}/`).toString()
  } catch {
    return ''
  }
}

// Размеры картинки в мета-тегах — только целые положительные числа.
function positiveInt(value) {
  const n = Number(value)
  return Number.isInteger(n) && n > 0 ? n : null
}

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
      const hasImage = Boolean(OG_IMAGE)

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
        const imageUrl = absoluteUrl(OG_IMAGE)
        const width = positiveInt(SEO.og_image_width)
        const height = positiveInt(SEO.og_image_height)
        tags.push({ tag: 'meta', attrs: { property: 'og:image', content: imageUrl }, injectTo: 'head' })
        if (SEO.og_image_type) {
          tags.push({ tag: 'meta', attrs: { property: 'og:image:type', content: SEO.og_image_type }, injectTo: 'head' })
        }
        if (SEO.og_image_alt) {
          tags.push({ tag: 'meta', attrs: { property: 'og:image:alt', content: SEO.og_image_alt }, injectTo: 'head' })
        }
        // width/height — только парой: часть скраперов ждёт оба или ни одного.
        if (width && height) {
          tags.push({ tag: 'meta', attrs: { property: 'og:image:width', content: String(width) }, injectTo: 'head' })
          tags.push({ tag: 'meta', attrs: { property: 'og:image:height', content: String(height) }, injectTo: 'head' })
        }
        tags.push({ tag: 'meta', attrs: { name: 'twitter:image', content: imageUrl }, injectTo: 'head' })
        if (SEO.og_image_alt) {
          tags.push({ tag: 'meta', attrs: { name: 'twitter:image:alt', content: SEO.og_image_alt }, injectTo: 'head' })
        }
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
      // Точечно по атрибутам: глобальная замена по домену задела бы og:image,
      // где тот же домен стоит в абсолютном URL картинки.
      if (CANONICAL) {
        html = html
          .replaceAll(`href="${CANONICAL}"`, `href="${CANONICAL}/privacy/"`)
          .replaceAll(`content="${CANONICAL}"`, `content="${CANONICAL}/privacy/"`)
      }

      fs.writeFileSync(path.join(privacyDir, 'index.html'), html)
    },
  }
}

// lastmod в sitemap — дата сборки, а не захардкоженная дата в репозитории.
function sitemapPlugin() {
  let outDir = 'dist'
  return {
    name: 'sitemap-lastmod',
    apply: 'build',
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir)
    },
    closeBundle() {
      const file = path.join(outDir, 'sitemap.xml')
      if (!fs.existsSync(file)) return
      const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Moscow' }).format(new Date())
      const xml = fs
        .readFileSync(file, 'utf8')
        .replace(/<lastmod>[^<]*<\/lastmod>/g, `<lastmod>${today}</lastmod>`)
      fs.writeFileSync(file, xml)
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
  plugins: [react(), seoPlugin(), privacyEntryPlugin(), sitemapPlugin()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
}))
