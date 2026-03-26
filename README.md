# MeLi Scraper

Servicio Node.js con Playwright para buscar autos en Mercado Libre.

## Deploy en Railway

1. Subí este proyecto a un repo de GitHub
2. Importalo en Railway
3. Agregá la variable de entorno `SCRAPER_SECRET` con un valor secreto largo

## Uso

POST /buscar
Header: x-secret: TU_SCRAPER_SECRET
Body: { "marca": "Honda", "modelo": "Civic", "precio_max": 10000000 }
