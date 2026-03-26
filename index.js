const express = require('express')
const { chromium } = require('playwright')

const app = express()
app.use(express.json())

const PORT = process.env.PORT || 3001
const SECRET = process.env.SCRAPER_SECRET || 'dev-secret'

// Health check
app.get('/', (req, res) => res.json({ ok: true, service: 'meli-scraper' }))

app.post('/buscar', async (req, res) => {
  // Verificar secret para que solo tu cron pueda llamarlo
  if (req.headers['x-secret'] !== SECRET) {
    return res.status(401).json({ error: 'No autorizado' })
  }

  const { marca, modelo, version, transmision, precio_min, precio_max, anio_min, anio_max, km_max, vendedor, ubicaciones } = req.body

  let browser
  try {
    browser = await chromium.launch({ 
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox']
    })
    
    const context = await browser.newContext({
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      locale: 'es-AR',
    })

    const page = await context.newPage()

    // Construir URL de búsqueda de MeLi
    let urlPath = 'https://autos.mercadolibre.com.ar'

    if (marca) urlPath += `/${marca.toLowerCase().replace(/\s+/g, '-')}`
    if (modelo) urlPath += `/${modelo.toLowerCase().replace(/\s+/g, '-')}`

    // Agregar filtros de año y ubicación en el path si existen
    if (ubicaciones && ubicaciones.length > 0) {
      const zona = ubicaciones[0].zona
      const zonaMap = {
        caba: 'caba',
        gba: 'bsas-gba',
        laplata: 'bsas-la-plata',
        mdp: 'bsas-costa-atlantica',
        cordoba: 'cordoba',
        santafe: 'santa-fe',
      }
      if (zonaMap[zona]) urlPath += `/${zonaMap[zona]}`
    }

    urlPath += '/'

    console.log('Navegando a:', urlPath)
    await page.goto(urlPath, { waitUntil: 'domcontentloaded', timeout: 30000 })

    // Esperar que carguen los resultados
    await page.waitForSelector('.ui-search-results, .ui-search-layout', { timeout: 15000 }).catch(() => {})

    // Extraer resultados
    const resultados = await page.evaluate(() => {
      const items = document.querySelectorAll('.ui-search-layout__item, .ui-search-result__wrapper')
      return Array.from(items).slice(0, 20).map(item => {
        const titulo = item.querySelector('.poly-component__title, .ui-search-item__title')?.textContent?.trim()
        const precio = item.querySelector('.andes-money-amount__fraction, .price-tag-fraction')?.textContent?.trim()
        const link = item.querySelector('a.poly-component__title, a.ui-search-link')?.href
        const imagen = item.querySelector('img')?.src
        const atributos = Array.from(item.querySelectorAll('.poly-attributes-list__item, .ui-search-item__details span')).map(a => a.textContent?.trim()).filter(Boolean)

        return { titulo, precio, link, imagen, atributos }
      }).filter(r => r.titulo && r.link)
    })

    await browser.close()

    // Filtrar por precio y km en código si se especificaron
    let filtrados = resultados

    if (precio_max || precio_min || km_max || anio_min || anio_max || transmision) {
      filtrados = resultados.filter(r => {
        const precioNum = r.precio ? parseInt(r.precio.replace(/\./g, '')) : null
        const atributosStr = r.atributos.join(' ').toLowerCase()

        if (precio_max && precioNum && precioNum > precio_max) return false
        if (precio_min && precioNum && precioNum < precio_min) return false
        if (km_max) {
          const kmMatch = atributosStr.match(/(\d+[\.\d]*)\s*km/)
          if (kmMatch) {
            const km = parseInt(kmMatch[1].replace(/\./g, ''))
            if (km > km_max) return false
          }
        }
        if (transmision) {
          if (!atributosStr.includes(transmision.toLowerCase())) return false
        }
        return true
      })
    }

    console.log(`Encontrados: ${resultados.length}, Filtrados: ${filtrados.length}`)
    return res.json({ ok: true, total: filtrados.length, resultados: filtrados })

  } catch (error) {
    if (browser) await browser.close().catch(() => {})
    console.error('Error scraping:', error.message)
    return res.status(500).json({ error: error.message })
  }
})

app.listen(PORT, () => console.log(`Scraper corriendo en puerto ${PORT}`))
