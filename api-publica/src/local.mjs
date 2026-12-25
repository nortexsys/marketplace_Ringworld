// Sirve la API (y, si está configurado, el MCP remoto) en la propia máquina, detrás de nginx.
import { createServer } from 'node:http'
import { readFileSync, realpathSync } from 'node:fs'
import { Readable } from 'node:stream'
import { fileURLToPath } from 'node:url'
import { crearLlamador, leerCa } from './base.mjs'
import { configuracionMcp, crearServidorPublico } from './servidor.mjs'

// El camino que decide la ruta tiene que ser el que vio nginx. Uno que no empiece por «/», o que el analizador de URL
// reescribiría («..», barras invertidas, caracteres sin codificar), se rechaza en vez de interpretarlo.
export function urlDe(cruda) {
  if (typeof cruda !== 'string' || !cruda.startsWith('/')) return null
  let url
  try {
    url = new URL(cruda, 'http://127.0.0.1')
  } catch {
    return null
  }
  return url.pathname === cruda.split('?', 1)[0] && url.origin === 'http://127.0.0.1' ? url : null
}

export function servir(manejar, puerto = 0) {
  const servidor = createServer(async (req, res) => {
    try {
      const url = urlDe(req.url)
      if (!url) {
        res.writeHead(400)
        res.end()
        return
      }
      const conCuerpo = !['GET', 'HEAD'].includes(req.method)
      // La URL se construye sin la cabecera Host: una Host con «/» o «?» cambiaría el camino que se ve aquí respecto
      // del que enrutó nginx. Nada de lo que se sirve depende del Host.
      const request = new Request(url, {
        method: req.method,
        headers: req.headers,
        ...(conCuerpo ? { body: Readable.toWeb(req), duplex: 'half' } : {}),
      })
      const r = await manejar(request)
      res.writeHead(r.status, Object.fromEntries(r.headers))
      res.end(Buffer.from(await r.arrayBuffer()))
    } catch {
      if (!res.headersSent) res.writeHead(400)
      res.end()
    }
  })
  // Topes de tiempo: cabeceras en 15 s y la petición entera en 30 s (la base corta sus consultas a los 20 s).
  servidor.headersTimeout = 15_000
  servidor.requestTimeout = 30_000
  return new Promise((ok) => servidor.listen(puerto, '127.0.0.1', () => ok(servidor)))
}

export const leerOpenapi = () => JSON.parse(readFileSync(new URL('../openapi.json', import.meta.url), 'utf8'))

// `realpath`: en el servidor se arranca por un enlace (`…/actual`) y Node resuelve el enlace en `import.meta.url`.
if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  const mcp = configuracionMcp()
  const { llamar, oauth, cerrar } = crearLlamador(process.env.RINGWORLD_API_DATABASE_URL, { ca: leerCa() })
  const servidor = await servir(
    crearServidorPublico({ llamar, oauth, openapi: leerOpenapi(), clavePublicaWebhooks: process.env.RINGWORLD_WEBHOOK_PUBLIC_KEY, mcp }),
    Number(process.env.PORT) || 8787,
  )
  console.log(`API en http://127.0.0.1:${servidor.address().port}/v1`)
  console.log(mcp ? `MCP remoto en ${mcp.publicUrl}/mcp` : 'MCP remoto apagado: falta RINGWORLD_PUBLIC_URL')

  // systemd para el servicio con SIGTERM: se deja de aceptar, se espera a lo que está en curso y se cierra la base.
  process.once('SIGTERM', () => {
    servidor.close(() => cerrar().finally(() => process.exit(0)))
    setTimeout(() => process.exit(0), 10_000).unref()
  })
}
