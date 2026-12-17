// Sirve la API en la propia máquina, con el mismo manejador que la función de Vercel.
import { createServer } from 'node:http'
import { readFileSync, realpathSync } from 'node:fs'
import { Readable } from 'node:stream'
import { fileURLToPath } from 'node:url'
import { crearLlamador, leerCa } from './base.mjs'
import { crearManejador } from './manejador.mjs'

export function servir(manejar, puerto = 0) {
  const servidor = createServer(async (req, res) => {
    try {
      const conCuerpo = !['GET', 'HEAD'].includes(req.method)
      const request = new Request(`http://${req.headers.host ?? 'localhost'}${req.url}`, {
        method: req.method,
        headers: req.headers,
        ...(conCuerpo ? { body: Readable.toWeb(req), duplex: 'half' } : {}),
      })
      const r = await manejar(request)
      res.writeHead(r.status, Object.fromEntries(r.headers))
      res.end(Buffer.from(await r.arrayBuffer()))
    } catch {
      res.writeHead(400).end()
    }
  })
  return new Promise((ok) => servidor.listen(puerto, '127.0.0.1', () => ok(servidor)))
}

export const leerOpenapi = () => JSON.parse(readFileSync(new URL('../openapi.json', import.meta.url), 'utf8'))

// `realpath`: en el servidor se arranca por un enlace (`…/actual`) y Node resuelve el enlace en `import.meta.url`.
if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  const { llamar, cerrar } = crearLlamador(process.env.RINGWORLD_API_DATABASE_URL, { ca: leerCa() })
  const servidor = await servir(
    crearManejador({ llamar, openapi: leerOpenapi(), clavePublicaWebhooks: process.env.RINGWORLD_WEBHOOK_PUBLIC_KEY }),
    Number(process.env.PORT) || 8787,
  )
  console.log(`API en http://127.0.0.1:${servidor.address().port}/v1`)

  // systemd para el servicio con SIGTERM: se deja de aceptar, se espera a lo que está en curso y se cierra la base.
  process.once('SIGTERM', () => {
    servidor.close(() => cerrar().finally(() => process.exit(0)))
    setTimeout(() => process.exit(0), 10_000).unref()
  })
}
